import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentModule } from '../payment/payment.module';

import { DatabaseModule } from 'src/database/database.module';
import { MailModule } from 'src/modules/mail/mail.module';
import { CancelSubscriptionHandler } from './application/commands/subscription/cancel-subscription/cancel-subscription.handler';
import { ProcessSubscriptionExpiryHandler } from './application/commands/subscription/process-subscription-expiry/process-subscription-expiry.handler';
import { ResumeSubscriptionHandler } from './application/commands/subscription/resume-subscription/resume-subscription.handler';
import { BillingSubscriptionLifecycleService } from './application/services/billing-subscription-lifecycle.service';
import { MailSubscriptionNoticeSender } from './infrastructure/mail/mail-subscription-notice-sender.adapter';
import { SqlSubscriptionExpiryReader } from './infrastructure/persistence/typeorm/adapters/sql-subscription-expiry-reader.adapter';
import { CreateBillingCheckoutHandler } from './application/commands/checkout/create-billing-checkout/create-billing-checkout.handler';
import { ProcessSepayPgIpnHandler } from './application/commands/webhook/process-sepay-pg-ipn/process-sepay-pg-ipn.handler';
import { ProcessSepayWebhookHandler } from './application/commands/webhook/process-sepay-webhook/process-sepay-webhook.handler';
import { ProcessStripeWebhookHandler } from './application/commands/webhook/process-stripe-webhook/process-stripe-webhook.handler';
import { GetWorkspaceEntitlementsHandler } from './application/queries/entitlement/get-workspace-entitlements/get-workspace-entitlements.handler';
import { GetBillingPaymentStatusHandler } from './application/queries/payment/get-billing-payment-status/get-billing-payment-status.handler';
import { ListWorkspacePaymentOrdersHandler } from './application/queries/payment/list-workspace-payment-orders/list-workspace-payment-orders.handler';
import { GetCheckoutQuoteHandler } from './application/queries/plan/get-checkout-quote/get-checkout-quote.handler';
import { ListBillingPlansHandler } from './application/queries/plan/list-billing-plans/list-billing-plans.handler';
import { GetWorkspaceSubscriptionHandler } from './application/queries/subscription/get-workspace-subscription/get-workspace-subscription.handler';
import { BillingEntitlementService } from './application/services/billing-entitlement.service';
import { BillingPaymentSettlementService } from './application/services/billing-payment-settlement.service';
import { PlanChangeQuoteService } from './application/services/plan-change-quote.service';
import { WorkspaceSubscriptionProvisioningService } from './application/services/workspace-subscription-provisioning.service';
import { BILLING_TYPES } from './billing.types';
import { SqlWorkspaceUsageReader } from './infrastructure/persistence/typeorm/adapters/sql-workspace-usage-reader.adapter';
import { BillingFeatureOrmEntity } from './infrastructure/persistence/typeorm/entities/billing-feature.orm-entity';
import { BillingPlanFeatureOrmEntity } from './infrastructure/persistence/typeorm/entities/billing-plan-feature.orm-entity';
import { BillingPlanPriceOrmEntity } from './infrastructure/persistence/typeorm/entities/billing-plan-price.orm-entity';
import { BillingPlanOrmEntity } from './infrastructure/persistence/typeorm/entities/billing-plan.orm-entity';
import { BillingWebhookEventOrmEntity } from './infrastructure/persistence/typeorm/entities/billing-webhook-event.orm-entity';
import { PaymentOrderOrmEntity } from './infrastructure/persistence/typeorm/entities/payment-order.orm-entity';
import { WorkspaceSubscriptionOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace-subscription.orm-entity';
import { TypeOrmBillingFeatureRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-billing-feature.repository';
import { TypeOrmBillingPlanFeatureRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-billing-plan-feature.repository';
import { TypeOrmBillingPlanPriceRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-billing-plan-price.repository';
import { TypeOrmBillingPlanRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-billing-plan.repository';
import { TypeOrmBillingWebhookEventRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-billing-webhook-event.repository';
import { TypeOrmPaymentOrderRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-payment-order.repository';
import { TypeOrmWorkspaceSubscriptionRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace-subscription.repository';
import { TypeOrmWorkspaceLimitRequestRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace-limit-request.repository';
import { WorkspaceLimitRequestOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace-limit-request.orm-entity';
import { CreateWorkspaceLimitRequestHandler } from './application/commands/limit-request/create-workspace-limit-request/create-workspace-limit-request.handler';
import { ListWorkspaceLimitRequestsHandler } from './application/queries/limit-request/list-workspace-limit-requests/list-workspace-limit-requests.handler';
import { BillingController } from './presentation/controllers/billing.controller';
import { SepayWebhookController } from './presentation/controllers/sepay-webhook.controller';

@Module({
  imports: [
    PaymentModule,
    DatabaseModule,
    MailModule,
    TypeOrmModule.forFeature([
      BillingPlanOrmEntity,
      BillingFeatureOrmEntity,
      BillingPlanFeatureOrmEntity,
      BillingPlanPriceOrmEntity,
      PaymentOrderOrmEntity,
      WorkspaceSubscriptionOrmEntity,
      BillingWebhookEventOrmEntity,
      WorkspaceLimitRequestOrmEntity,
    ]),
  ],

  controllers: [BillingController, SepayWebhookController],

  providers: [
    {
      provide: BILLING_TYPES.repositories.BillingPlanRepository,
      useClass: TypeOrmBillingPlanRepository,
    },
    {
      provide: BILLING_TYPES.repositories.BillingFeatureRepository,
      useClass: TypeOrmBillingFeatureRepository,
    },
    {
      provide: BILLING_TYPES.repositories.BillingPlanFeatureRepository,
      useClass: TypeOrmBillingPlanFeatureRepository,
    },
    {
      provide: BILLING_TYPES.repositories.BillingPlanPriceRepository,
      useClass: TypeOrmBillingPlanPriceRepository,
    },
    {
      provide: BILLING_TYPES.repositories.PaymentOrderRepository,
      useClass: TypeOrmPaymentOrderRepository,
    },
    {
      provide: BILLING_TYPES.repositories.WorkspaceSubscriptionRepository,
      useClass: TypeOrmWorkspaceSubscriptionRepository,
    },
    {
      provide: BILLING_TYPES.repositories.BillingWebhookEventRepository,
      useClass: TypeOrmBillingWebhookEventRepository,
    },
    {
      provide: BILLING_TYPES.repositories.WorkspaceLimitRequestRepository,
      useClass: TypeOrmWorkspaceLimitRequestRepository,
    },
    {
      provide: BILLING_TYPES.applications.CreateWorkspaceLimitRequestHandler,
      useClass: CreateWorkspaceLimitRequestHandler,
    },
    {
      provide: BILLING_TYPES.applications.ListWorkspaceLimitRequestsHandler,
      useClass: ListWorkspaceLimitRequestsHandler,
    },
    {
      provide: BILLING_TYPES.applications.ListBillingPlansHandler,
      useClass: ListBillingPlansHandler,
    },
    {
      provide: BILLING_TYPES.services.PlanChangeQuoteService,
      useClass: PlanChangeQuoteService,
    },
    {
      provide: BILLING_TYPES.applications.GetCheckoutQuoteHandler,
      useClass: GetCheckoutQuoteHandler,
    },
    {
      provide: BILLING_TYPES.applications.CreateBillingCheckoutHandler,
      useClass: CreateBillingCheckoutHandler,
    },
    {
      provide: BILLING_TYPES.services.WorkspaceSubscriptionProvisioningService,
      useClass: WorkspaceSubscriptionProvisioningService,
    },
    {
      provide: BILLING_TYPES.applications.ProcessSepayWebhookHandler,
      useClass: ProcessSepayWebhookHandler,
    },
    {
      provide: BILLING_TYPES.services.BillingPaymentSettlementService,
      useClass: BillingPaymentSettlementService,
    },
    {
      provide: BILLING_TYPES.applications.ProcessSepayPgIpnHandler,
      useClass: ProcessSepayPgIpnHandler,
    },
    {
      provide: BILLING_TYPES.applications.ProcessStripeWebhookHandler,
      useClass: ProcessStripeWebhookHandler,
    },
    {
      provide: BILLING_TYPES.applications.GetBillingPaymentStatusHandler,
      useClass: GetBillingPaymentStatusHandler,
    },
    {
      provide: BILLING_TYPES.applications.GetWorkspaceSubscriptionHandler,
      useClass: GetWorkspaceSubscriptionHandler,
    },
    {
      provide: BILLING_TYPES.applications.ListWorkspacePaymentOrdersHandler,
      useClass: ListWorkspacePaymentOrdersHandler,
    },
    {
      provide: BILLING_TYPES.services.WorkspaceUsageReader,
      useClass: SqlWorkspaceUsageReader,
    },
    {
      provide: BILLING_TYPES.services.BillingEntitlementService,
      useClass: BillingEntitlementService,
    },
    {
      provide: BILLING_TYPES.services.WorkspaceEntitlementPort,
      useExisting: BILLING_TYPES.services.BillingEntitlementService,
    },
    {
      provide: BILLING_TYPES.applications.GetWorkspaceEntitlementsHandler,
      useClass: GetWorkspaceEntitlementsHandler,
    },
    {
      provide: BILLING_TYPES.services.SubscriptionExpiryReader,
      useClass: SqlSubscriptionExpiryReader,
    },
    {
      provide: BILLING_TYPES.services.SubscriptionNoticeSender,
      useClass: MailSubscriptionNoticeSender,
    },
    {
      provide: BILLING_TYPES.services.SubscriptionLifecyclePort,
      useClass: BillingSubscriptionLifecycleService,
    },
    {
      provide: BILLING_TYPES.applications.CancelSubscriptionHandler,
      useClass: CancelSubscriptionHandler,
    },
    {
      provide: BILLING_TYPES.applications.ResumeSubscriptionHandler,
      useClass: ResumeSubscriptionHandler,
    },
    {
      provide: BILLING_TYPES.applications.ProcessSubscriptionExpiryHandler,
      useClass: ProcessSubscriptionExpiryHandler,
    },
  ],
  exports: [
    BILLING_TYPES.applications.ProcessStripeWebhookHandler,
    BILLING_TYPES.services.WorkspaceEntitlementPort,
    BILLING_TYPES.services.SubscriptionLifecyclePort,
    BILLING_TYPES.applications.ProcessSubscriptionExpiryHandler,
  ],
})
export class BillingModule {}
