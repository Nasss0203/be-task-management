import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { DataSource } from 'typeorm';

import { ErrorCode } from 'src/common/constants/error-code.constant';
import {
  activeTransactionManager,
  TypeOrmUnitOfWork,
} from 'src/common/helper/unit-work.typeorm';
import {
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';
import type {
  CreateStripeCheckoutInput,
  StripeCheckoutPort,
} from '../payment/application/ports/stripe-checkout.port';
import { CreateBillingCheckoutCommand } from './application/commands/checkout/create-billing-checkout/create-billing-checkout.command';
import { CreateBillingCheckoutHandler } from './application/commands/checkout/create-billing-checkout/create-billing-checkout.handler';
import { ProcessStripeWebhookCommand } from './application/commands/webhook/process-stripe-webhook/process-stripe-webhook.command';
import { ProcessStripeWebhookHandler } from './application/commands/webhook/process-stripe-webhook/process-stripe-webhook.handler';
import { BillingPaymentSettlementService } from './application/services/billing-payment-settlement.service';
import { PlanChangeQuoteService } from './application/services/plan-change-quote.service';
import { WorkspaceSubscriptionProvisioningService } from './application/services/workspace-subscription-provisioning.service';
import { BillingPlanPriceOrmEntity } from './infrastructure/persistence/typeorm/entities/billing-plan-price.orm-entity';
import { BillingPlanOrmEntity } from './infrastructure/persistence/typeorm/entities/billing-plan.orm-entity';
import { BillingWebhookEventOrmEntity } from './infrastructure/persistence/typeorm/entities/billing-webhook-event.orm-entity';
import { PaymentOrderOrmEntity } from './infrastructure/persistence/typeorm/entities/payment-order.orm-entity';
import { WorkspaceSubscriptionOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace-subscription.orm-entity';
import { TypeOrmBillingPlanPriceRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-billing-plan-price.repository';
import { TypeOrmBillingPlanRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-billing-plan.repository';
import { TypeOrmBillingWebhookEventRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-billing-webhook-event.repository';
import { TypeOrmPaymentOrderRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-payment-order.repository';
import { TypeOrmWorkspaceSubscriptionRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace-subscription.repository';

const ROUNDS = 5;
const PLUS = randomUUID();
const BUSINESS = randomUUID();
const PLUS_MONTH = randomUUID();
const BUSINESS_MONTH = randomUUID();
const BUSINESS_YEAR = randomUUID();

class FakeStripe implements StripeCheckoutPort {
  readonly sessions = new Map<string, 'open' | 'expired' | 'complete'>();
  readonly closed: string[] = [];
  isDown = false;

  createCheckout(input: CreateStripeCheckoutInput) {
    this.replay(input);
    return Promise.resolve({
      checkoutUrl: `https://stripe.test/${input.paymentOrderId}`,
      checkoutMethod: 'GET' as const,
      checkoutFields: {},
    });
  }

  async closeCheckout(input: CreateStripeCheckoutInput) {
    await Promise.resolve();
    if (this.isDown) throw new Error('Stripe is down');

    this.replay(input);
    if (this.sessions.get(input.paymentOrderId) === 'complete') {
      return 'COMPLETED' as const;
    }

    this.sessions.set(input.paymentOrderId, 'expired');
    this.closed.push(input.paymentOrderId);
    return 'EXPIRED' as const;
  }

  createMarketplaceCheckout(): never {
    throw new Error('Not used by billing');
  }

  private replay({ paymentOrderId }: CreateStripeCheckoutInput) {
    if (activeTransactionManager()) {
      throw new Error('Stripe was called inside a transaction');
    }
    if (!this.sessions.has(paymentOrderId)) {
      this.sessions.set(paymentOrderId, 'open');
    }
  }
}

describe('One open checkout per workspace', () => {
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let stripe: FakeStripe;
  let checkout: CreateBillingCheckoutHandler;
  let webhook: ProcessStripeWebhookHandler;
  let userId: string;
  let workspaceId: string;

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect();
    userId = await createUser(db, 'buyer');
    await db.query(`
      INSERT INTO billing_plans (id, code, name) VALUES
        ('${PLUS}', 'PLUS', 'Plus'), ('${BUSINESS}', 'BUSINESS', 'Business');
      INSERT INTO billing_plan_prices (id, plan_id, billing_interval, currency, amount) VALUES
        ('${PLUS_MONTH}', '${PLUS}', 'MONTHLY', 'VND', 99000),
        ('${BUSINESS_MONTH}', '${BUSINESS}', 'MONTHLY', 'VND', 249000),
        ('${BUSINESS_YEAR}', '${BUSINESS}', 'YEARLY', 'VND', 2490000);
    `);
  }, 90000);

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  beforeEach(async () => {
    const uow = new TypeOrmUnitOfWork(db);
    const prices = new TypeOrmBillingPlanPriceRepository(
      db.getRepository(BillingPlanPriceOrmEntity),
    );
    const orders = new TypeOrmPaymentOrderRepository(
      db.getRepository(PaymentOrderOrmEntity),
    );
    const subscriptions = new TypeOrmWorkspaceSubscriptionRepository(
      db.getRepository(WorkspaceSubscriptionOrmEntity),
    );
    stripe = new FakeStripe();
    checkout = new CreateBillingCheckoutHandler(
      prices,
      orders,
      new WorkspaceSubscriptionProvisioningService(
        new TypeOrmBillingPlanRepository(
          db.getRepository(BillingPlanOrmEntity),
        ),
        subscriptions,
      ),
      new PlanChangeQuoteService(prices),
      stripe,
      uow,
    );
    webhook = new ProcessStripeWebhookHandler(
      new TypeOrmBillingWebhookEventRepository(
        db.getRepository(BillingWebhookEventOrmEntity),
      ),
      orders,
      new BillingPaymentSettlementService(orders, prices, subscriptions),
      uow,
      { publish: jest.fn() } as never,
    );
    await startPlusWorkspace();
  });

  const startPlusWorkspace = async () => {
    workspaceId = await createWorkspace(db, userId, randomUUID());
    await db.query(
      `INSERT INTO workspace_subscriptions
         (id, workspace_id, plan_id, plan_price_id, provider, status, current_period_start, current_period_end)
       VALUES ($1, $2, $3, $4, 'STRIPE', 'ACTIVE', now() - interval '5 days', now() + interval '25 days')`,
      [randomUUID(), workspaceId, PLUS, PLUS_MONTH],
    );
  };

  const open = (planPriceId: string) =>
    checkout.execute(
      new CreateBillingCheckoutCommand(workspaceId, planPriceId, userId),
    );

  const storedOrders = () =>
    db.query<Array<{ id: string; status: string }>>(
      `SELECT id, status::text FROM payment_orders WHERE workspace_id = $1 ORDER BY created_at`,
      [workspaceId],
    );

  it('closes the earlier checkout when another price is chosen', async () => {
    const monthly = await open(BUSINESS_MONTH);
    const yearly = await open(BUSINESS_YEAR);

    expect(monthly.creditAmount).toBeGreaterThan(0);
    expect(yearly.creditAmount).toBe(monthly.creditAmount);
    expect(await storedOrders()).toEqual([
      { id: monthly.paymentOrderId, status: 'CANCELED' },
      { id: yearly.paymentOrderId, status: 'PENDING' },
    ]);
    expect(Object.fromEntries(stripe.sessions)).toEqual({
      [monthly.paymentOrderId]: 'expired',
      [yearly.paymentOrderId]: 'open',
    });
  });

  it('reuses the waiting order when the same price is chosen again', async () => {
    const first = await open(BUSINESS_MONTH);
    const second = await open(BUSINESS_MONTH);

    expect(second.paymentOrderId).toBe(first.paymentOrderId);
    expect(stripe.closed).toEqual([]);
    expect(await storedOrders()).toEqual([
      { id: first.paymentOrderId, status: 'PENDING' },
    ]);
  });

  it('refuses another price while a finished payment waits for its webhook', async () => {
    const monthly = await open(BUSINESS_MONTH);
    stripe.sessions.set(monthly.paymentOrderId, 'complete');

    await expect(open(BUSINESS_YEAR)).rejects.toMatchObject({
      status: 409,
      response: { code: ErrorCode.CHECKOUT_PAYMENT_PROCESSING },
    });
    expect(await storedOrders()).toEqual([
      { id: monthly.paymentOrderId, status: 'PENDING' },
    ]);

    await webhook.execute(
      new ProcessStripeWebhookCommand({
        id: `evt_${randomUUID()}`,
        type: 'checkout.session.completed',
        livemode: false,
        created: Math.floor(Date.now() / 1000),
        data: {
          object: {
            livemode: false,
            mode: 'payment',
            status: 'complete',
            payment_status: 'paid',
            payment_method_types: ['card'],
            payment_intent: 'pi_test',
            client_reference_id: monthly.paymentOrderId,
            amount_total: monthly.amount,
            currency: 'vnd',
            metadata: {
              orderCode: monthly.orderCode,
              paymentOrderId: monthly.paymentOrderId,
              workspaceId,
            },
          },
        },
      } as unknown as Stripe.Event),
    );

    expect(await storedOrders()).toEqual([
      { id: monthly.paymentOrderId, status: 'PAID' },
    ]);
    expect(
      await db.query(
        `SELECT plan_id FROM workspace_subscriptions WHERE workspace_id = $1`,
        [workspaceId],
      ),
    ).toEqual([{ plan_id: BUSINESS }]);
  });

  it('changes nothing when Stripe cannot close the earlier checkout', async () => {
    const monthly = await open(BUSINESS_MONTH);
    stripe.isDown = true;

    await expect(open(BUSINESS_YEAR)).rejects.toThrow('Stripe is down');

    expect(await storedOrders()).toEqual([
      { id: monthly.paymentOrderId, status: 'PENDING' },
    ]);
  });

  it('leaves at most one order open when two people choose different prices', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await startPlusWorkspace();

      await Promise.all([open(BUSINESS_MONTH), open(BUSINESS_YEAR)]);

      const orders = await storedOrders();
      expect(orders.map(({ status }) => status).sort()).toEqual([
        'CANCELED',
        'PENDING',
      ]);
      for (const { id, status } of orders) {
        expect(stripe.sessions.get(id)).toBe(
          status === 'PENDING' ? 'open' : 'expired',
        );
      }
    }
  });
});
