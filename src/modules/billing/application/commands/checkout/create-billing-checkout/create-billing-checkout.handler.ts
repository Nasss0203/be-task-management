import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { ErrorCode } from 'src/common/constants/error-code.constant';
import type {
  CreateStripeCheckoutInput,
  StripeCheckoutPort,
} from 'src/modules/payment/application/ports/stripe-checkout.port';
import { PAYMENT_TYPES } from 'src/modules/payment/payment.types';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

import { BILLING_TYPES } from '../../../../billing.types';
import { BillingProvider } from '../../../../domain/constants/billing-provider.constant';
import type { BillingPlanPrice } from '../../../../domain/entities/billing-plan-price.entity';
import { PaymentOrder } from '../../../../domain/entities/payment-order.entity';
import type { WorkspaceSubscription } from '../../../../domain/entities/workspace-subscription.entity';
import type { BillingPlanPriceRepository } from '../../../../domain/repositories/billing-plan-price.repository';
import type { PaymentOrderRepository } from '../../../../domain/repositories/payment-order.repository';
import { CreateBillingCheckoutResponseDto } from '../../../dto/response/create-billing-checkout.response.dto';
import { PlanChangeQuoteService } from '../../../services/plan-change-quote.service';
import { WorkspaceSubscriptionProvisioningService } from '../../../services/workspace-subscription-provisioning.service';
import { CreateBillingCheckoutCommand } from './create-billing-checkout.command';

const CHECKOUT_EXPIRATION_MS = 60 * 60 * 1000;
const MAX_CLOSING_ROUNDS = 3;

type CheckoutPreparation =
  | { order: PaymentOrder }
  | { order: null; ordersToClose: PaymentOrder[] };

@Injectable()
export class CreateBillingCheckoutHandler {
  constructor(
    @Inject(BILLING_TYPES.repositories.BillingPlanPriceRepository)
    private readonly billingPlanPriceRepository: BillingPlanPriceRepository,

    @Inject(BILLING_TYPES.repositories.PaymentOrderRepository)
    private readonly paymentOrderRepository: PaymentOrderRepository,

    @Inject(BILLING_TYPES.services.WorkspaceSubscriptionProvisioningService)
    private readonly subscriptionProvisioningService: WorkspaceSubscriptionProvisioningService,

    @Inject(BILLING_TYPES.services.PlanChangeQuoteService)
    private readonly planChangeQuoteService: PlanChangeQuoteService,

    @Inject(PAYMENT_TYPES.providers.StripeCheckoutService)
    private readonly stripeCheckoutService: StripeCheckoutPort,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(
    command: CreateBillingCheckoutCommand,
  ): Promise<CreateBillingCheckoutResponseDto> {
    const closedOrderIds = new Set<string>();

    for (let round = 0; ; round += 1) {
      const preparation = await this.unitOfWork.runInTransaction(
        async (context) => {
          await this.paymentOrderRepository.lockWorkspace(
            command.workspaceId,
            context,
          );
          return this.prepareOrder(command, closedOrderIds, context);
        },
      );
      // Commit the order before calling a gateway; failed calls can retry the same ID.
      if (preparation.order) return this.toResponse(preparation.order);

      if (round === MAX_CLOSING_ROUNDS) {
        throw new ConflictException(
          'Other checkouts are being opened for this workspace, try again',
        );
      }

      for (const order of preparation.ordersToClose) {
        await this.closeCheckout(order);
        closedOrderIds.add(order.getId());
      }
    }
  }

  private async closeCheckout(order: PaymentOrder): Promise<void> {
    const outcome = await this.stripeCheckoutService.closeCheckout(
      this.toStripeInput(order),
    );

    if (outcome === 'COMPLETED') {
      throw new ConflictException({
        code: ErrorCode.CHECKOUT_PAYMENT_PROCESSING,
        message:
          'An earlier payment is still being processed, try again in a few minutes',
      });
    }
  }

  private async prepareOrder(
    command: CreateBillingCheckoutCommand,
    closedOrderIds: ReadonlySet<string>,
    context: PersistenceContext,
  ): Promise<CheckoutPreparation> {
    const planPrice = await this.billingPlanPriceRepository.findActiveById(
      command.planPriceId,
      context,
    );

    if (!planPrice) {
      throw new NotFoundException('Billing plan price not found or inactive');
    }

    if (planPrice.getCurrency() !== 'VND') {
      throw new BadRequestException(
        'Billing checkout currently supports VND only',
      );
    }

    const now = new Date();
    const pendingOrders =
      await this.paymentOrderRepository.findUnexpiredPendingForUpdate(
        command.workspaceId,
        now,
        context,
      );
    const existingPaymentOrder = pendingOrders.find(
      (order) => order.getPlanPriceId() === command.planPriceId,
    );
    const otherOrders = pendingOrders.filter(
      (order) => order !== existingPaymentOrder,
    );

    const subscription =
      await this.subscriptionProvisioningService.getOrCreateInitialFree(
        command.workspaceId,
        context,
      );

    const order = existingPaymentOrder
      ? await this.reuseOrder(existingPaymentOrder, subscription, now, context)
      : await this.buildOrder(command, planPrice, subscription, now, context);

    const ordersToClose = otherOrders.filter(
      (other) => !closedOrderIds.has(other.getId()),
    );
    if (ordersToClose.length) return { order: null, ordersToClose };

    for (const other of otherOrders) {
      other.cancel(now);
      await this.paymentOrderRepository.save(other, context);
    }

    return {
      order: existingPaymentOrder
        ? order
        : await this.paymentOrderRepository.save(order, context),
    };
  }

  private async reuseOrder(
    order: PaymentOrder,
    subscription: WorkspaceSubscription,
    now: Date,
    context: PersistenceContext,
  ): Promise<PaymentOrder> {
    const orderSubscriptionId = order.getSubscriptionId();

    if (orderSubscriptionId && orderSubscriptionId !== subscription.getId()) {
      throw new ConflictException(
        'Pending payment order belongs to another subscription',
      );
    }

    if (!orderSubscriptionId) {
      order.attachSubscription(subscription.getId(), now);
      return this.paymentOrderRepository.save(order, context);
    }

    return order;
  }

  private async buildOrder(
    command: CreateBillingCheckoutCommand,
    planPrice: BillingPlanPrice,
    subscription: WorkspaceSubscription,
    now: Date,
    context: PersistenceContext,
  ): Promise<PaymentOrder> {
    const quote = await this.planChangeQuoteService.quote(
      subscription,
      planPrice,
      now,
      context,
    );
    this.planChangeQuoteService.assertAllowed(quote);

    return PaymentOrder.create({
      workspaceId: command.workspaceId,
      subscriptionId: subscription.getId(),
      planPriceId: planPrice.getId(),
      provider: BillingProvider.STRIPE,
      orderCode: this.generateOrderCode(),
      amount: quote.amount,
      creditAmount: quote.creditAmount,
      currency: planPrice.getCurrency(),
      expiresAt: new Date(now.getTime() + CHECKOUT_EXPIRATION_MS),
      createdBy: command.actorId,
      createdAt: now,
      updatedAt: now,
    });
  }

  private generateOrderCode(): string {
    const uniquePart = randomUUID().replace(/-/g, '').toUpperCase();

    return `TM${uniquePart}`;
  }

  private async toResponse(
    paymentOrder: PaymentOrder,
  ): Promise<CreateBillingCheckoutResponseDto> {
    const checkout = await this.stripeCheckoutService.createCheckout(
      this.toStripeInput(paymentOrder),
    );

    return {
      paymentOrderId: paymentOrder.getId(),
      workspaceId: paymentOrder.getWorkspaceId(),
      planPriceId: paymentOrder.getPlanPriceId(),
      orderCode: paymentOrder.getOrderCode(),
      amount: paymentOrder.getAmount(),
      creditAmount: paymentOrder.getCreditAmount(),
      currency: paymentOrder.getCurrency(),
      provider: paymentOrder.getProvider(),
      status: paymentOrder.getStatus(),
      expiresAt: this.requireExpiresAt(paymentOrder),
      ...checkout,
    };
  }

  private toStripeInput(paymentOrder: PaymentOrder): CreateStripeCheckoutInput {
    return {
      paymentOrderId: paymentOrder.getId(),
      workspaceId: paymentOrder.getWorkspaceId(),
      orderCode: paymentOrder.getOrderCode(),
      amount: paymentOrder.getAmount(),
      currency: paymentOrder.getCurrency(),
      expiresAt: this.requireExpiresAt(paymentOrder),
    };
  }

  private requireExpiresAt(paymentOrder: PaymentOrder): Date {
    const expiresAt = paymentOrder.getExpiresAt();

    if (!expiresAt) {
      throw new Error('Checkout payment order must have an expiration time');
    }

    return expiresAt;
  }
}
