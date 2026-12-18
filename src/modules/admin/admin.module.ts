import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';

import { BillingModule } from '../billing/billing.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ADMIN_TYPES } from './admin.types';
import { ApproveAdminLimitRequestHandler } from './application/commands/approve-admin-limit-request/approve-admin-limit-request.handler';
import { RejectAdminLimitRequestHandler } from './application/commands/reject-admin-limit-request/reject-admin-limit-request.handler';
import { RevokeAdminLimitRequestHandler } from './application/commands/revoke-admin-limit-request/revoke-admin-limit-request.handler';
import { ListAdminLimitRequestsHandler } from './application/queries/list-admin-limit-requests/list-admin-limit-requests.handler';
import { LimitRequestNotifier } from './application/services/limit-request-notifier.service';
import { TypeOrmAdminLimitRequestStore } from './infrastructure/persistence/typeorm/writers/typeorm-admin-limit-request.store';
import { AdminLimitRequestsController } from './presentation/http/controllers/admin-limit-requests.controller';
import { UpdateAdminBillingPlanPricingHandler } from './application/commands/update-admin-billing-plan-pricing/update-admin-billing-plan-pricing.handler';
import { UpdateAdminBillingPlanHandler } from './application/commands/update-admin-billing-plan/update-admin-billing-plan.handler';
import { UpdateAdminUserRoleHandler } from './application/commands/update-admin-user-role/update-admin-user-role.handler';
import { UpdateAdminUserStatusHandler } from './application/commands/update-admin-user-status/update-admin-user-status.handler';
import { GetAdminAccessHandler } from './application/queries/get-admin-access/get-admin-access.handler';
import { ListAdminAccessRolesHandler } from './application/queries/list-admin-access-roles/list-admin-access-roles.handler';
import { GetAdminBillingOverviewHandler } from './application/queries/get-admin-billing-overview/get-admin-billing-overview.handler';
import { GetAdminBillingPlanHandler } from './application/queries/get-admin-billing-plan/get-admin-billing-plan.handler';
import { GetAdminDashboardOverviewHandler } from './application/queries/get-admin-dashboard-overview/get-admin-dashboard-overview.handler';
import { GetAdminUserHandler } from './application/queries/get-admin-user/get-admin-user.handler';
import { GetAdminWorkspaceHandler } from './application/queries/get-admin-workspace/get-admin-workspace.handler';
import { GetAdminWorkspaceUsageHandler } from './application/queries/get-admin-workspace-usage/get-admin-workspace-usage.handler';
import { ListAdminBillingPaymentOrdersHandler } from './application/queries/list-admin-billing-payment-orders/list-admin-billing-payment-orders.handler';
import { ListAdminBillingPlansHandler } from './application/queries/list-admin-billing-plans/list-admin-billing-plans.handler';
import { ListAdminBillingSubscriptionsHandler } from './application/queries/list-admin-billing-subscriptions/list-admin-billing-subscriptions.handler';
import { ListAdminBillingWebhookEventsHandler } from './application/queries/list-admin-billing-webhook-events/list-admin-billing-webhook-events.handler';
import { ListAdminUsersHandler } from './application/queries/list-admin-users/list-admin-users.handler';
import { ListAdminWorkspaceMembersHandler } from './application/queries/list-admin-workspace-members/list-admin-workspace-members.handler';
import { ListAdminUserWorkspacesHandler } from './application/queries/list-admin-user-workspaces/list-admin-user-workspaces.handler';
import { ListAdminWorkspacePagesHandler } from './application/queries/list-admin-workspace-pages/list-admin-workspace-pages.handler';
import { ListAdminWorkspaceTeamspacesHandler } from './application/queries/list-admin-workspace-teamspaces/list-admin-workspace-teamspaces.handler';
import { ListAdminWorkspacesHandler } from './application/queries/list-admin-workspaces/list-admin-workspaces.handler';
import { AdminAuthorizationService } from './application/services/admin-authorization.service';
import { TypeOrmAdminBillingPlanReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-billing-plan.reader';
import { TypeOrmAdminBillingWebhookReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-billing-webhook.reader';
import { TypeOrmAdminBillingReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-billing.reader';
import { TypeOrmAdminDashboardReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-dashboard.reader';
import { TypeOrmAdminTrendReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-trend.reader';
import { GetAdminDashboardTrendHandler } from './application/queries/get-admin-dashboard-trend/get-admin-dashboard-trend.handler';
import { GetAdminBillingRevenueTrendHandler } from './application/queries/get-admin-billing-revenue-trend/get-admin-billing-revenue-trend.handler';
import { GetAdminMarketplaceSalesTrendHandler } from './application/queries/get-admin-marketplace-sales-trend/get-admin-marketplace-sales-trend.handler';
import { TypeOrmAdminUserReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-user.reader';
import { TypeOrmAdminWorkspaceReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-workspace.reader';
import { TypeOrmAdminBillingPlanWriter } from './infrastructure/persistence/typeorm/writers/typeorm-admin-billing-plan.writer';
import { TypeOrmAdminUserWriter } from './infrastructure/persistence/typeorm/writers/typeorm-admin-user.writer';
import { AdminAccessController } from './presentation/http/controllers/admin-access.controller';
import { AdminBillingController } from './presentation/http/controllers/admin-billing.controller';
import { AdminDashboardController } from './presentation/http/controllers/admin-dashboard.controller';
import { AdminTemplateCategoryController } from './presentation/http/controllers/admin-template-category.controller';
import { AdminUsersController } from './presentation/http/controllers/admin-users.controller';
import { AdminWorkspacesController } from './presentation/http/controllers/admin-workspaces.controller';
import { AdminPermissionGuard } from './presentation/http/guards/admin-permission.guard';

import { AdminTemplatePurchaseController } from './presentation/http/controllers/admin-template-purchase.controller';
import { AdminMarketplaceCommissionController } from './presentation/http/controllers/admin-marketplace-commission.controller';
import { AdminMarketplaceSalesController } from './presentation/http/controllers/admin-marketplace-sales.controller';
import { TypeOrmAdminMarketplaceSalesReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-marketplace-sales.reader';
import { GetAdminMarketplaceSalesOverviewHandler } from './application/queries/get-admin-marketplace-sales-overview/get-admin-marketplace-sales-overview.handler';
import { ListAdminMarketplaceSalesHandler } from './application/queries/list-admin-marketplace-sales/list-admin-marketplace-sales.handler';
import { ListAdminReconciliationPurchasesHandler } from './application/queries/list-admin-reconciliation-purchases/list-admin-reconciliation-purchases.handler';
import { AdminTemplatesController } from './presentation/http/controllers/admin-templates.controller';
import { TypeOrmAdminTemplateReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-template.reader';
import { GetAdminTemplatesOverviewHandler } from './application/queries/get-admin-templates-overview/get-admin-templates-overview.handler';
import { ListAdminTemplatesHandler } from './application/queries/list-admin-templates/list-admin-templates.handler';
import { AdminPublishedSitesController } from './presentation/http/controllers/admin-published-sites.controller';
import { TypeOrmAdminPublishedSiteReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-published-site.reader';
import { GetAdminPublishedSitesOverviewHandler } from './application/queries/get-admin-published-sites-overview/get-admin-published-sites-overview.handler';
import { ListAdminPublishedSitesHandler } from './application/queries/list-admin-published-sites/list-admin-published-sites.handler';
import { GetAdminPublishedSiteHandler } from './application/queries/get-admin-published-site/get-admin-published-site.handler';
import { DisableAdminPublishedSiteHandler } from './application/commands/disable-admin-published-site/disable-admin-published-site.handler';
import { RestoreAdminPublishedSiteHandler } from './application/commands/restore-admin-published-site/restore-admin-published-site.handler';
import { TypeOrmAdminPublishedSiteWriter } from './infrastructure/persistence/typeorm/writers/typeorm-admin-published-site.writer';
import { AdminActivitiesController } from './presentation/http/controllers/admin-activities.controller';
import { TypeOrmAdminActivityReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-activity.reader';
import { ListAdminActivitiesHandler } from './application/queries/list-admin-activities/list-admin-activities.handler';
import { AdminSessionsController } from './presentation/http/controllers/admin-sessions.controller';
import { AdminAiController } from './presentation/http/controllers/admin-ai.controller';
import { AdminNotificationsController } from './presentation/http/controllers/admin-notifications.controller';
import { TypeOrmAdminNotificationReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-notification.reader';
import { GetAdminNotificationOverviewHandler } from './application/queries/get-admin-notification-overview/get-admin-notification-overview.handler';
import { AdminJobsController } from './presentation/http/controllers/admin-jobs.controller';
import { BullMqAdminFailedJobListener } from './infrastructure/queue/bullmq-admin-failed-job.listener';
import { BullMqAdminQueueReader } from './infrastructure/queue/bullmq-admin-queue.reader';
import { GetAdminJobQueuesHandler } from './application/queries/get-admin-job-queues/get-admin-job-queues.handler';
import { BullMqAdminFailedJobStore } from './infrastructure/queue/bullmq-admin-failed-job.store';
import { ListAdminFailedJobsHandler } from './application/queries/list-admin-failed-jobs/list-admin-failed-jobs.handler';
import { RetryAdminFailedJobHandler } from './application/commands/retry-admin-failed-job/retry-admin-failed-job.handler';
import { ADMIN_MONITORED_QUEUES } from './infrastructure/queue/admin-monitored-queues';
import { TypeOrmAdminAiReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-ai.reader';
import { GetAdminAiOverviewHandler } from './application/queries/get-admin-ai-overview/get-admin-ai-overview.handler';
import { ListAdminAiGenerationsHandler } from './application/queries/list-admin-ai-generations/list-admin-ai-generations.handler';
import { AdminLoginAttemptsController } from './presentation/http/controllers/admin-login-attempts.controller';
import { ListAdminLoginAttemptsHandler } from './application/queries/list-admin-login-attempts/list-admin-login-attempts.handler';
import { TypeOrmAdminSessionReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-session.reader';
import { GetAdminSessionsOverviewHandler } from './application/queries/get-admin-sessions-overview/get-admin-sessions-overview.handler';
import { ListAdminSessionsHandler } from './application/queries/list-admin-sessions/list-admin-sessions.handler';
import { GetAdminUserIpHistoryHandler } from './application/queries/get-admin-user-ip-history/get-admin-user-ip-history.handler';
import {
  RevokeAdminSessionHandler,
  RevokeAdminUserSessionsHandler,
} from './application/commands/revoke-admin-session/revoke-admin-session.handler';
import { TypeOrmAdminSessionWriter } from './infrastructure/persistence/typeorm/writers/typeorm-admin-session.writer';
import { AdminActionsController } from './presentation/http/controllers/admin-actions.controller';
import { TypeOrmAdminActionReader } from './infrastructure/persistence/typeorm/readers/typeorm-admin-action.reader';
import { TypeOrmAdminActionRecorder } from './infrastructure/persistence/typeorm/writers/typeorm-admin-action.recorder';
import { ListAdminActionsHandler } from './application/queries/list-admin-actions/list-admin-actions.handler';
import { ContentModule } from 'src/modules/content/content.module';
import { MailModule } from 'src/modules/mail/mail.module';
import { InviteAdminUserHandler } from './application/commands/invite-admin-user/invite-admin-user.handler';
import { ResendAdminInvitationHandler } from './application/commands/resend-admin-invitation/resend-admin-invitation.handler';
@Module({
  imports: [
    MarketplaceModule,
    BillingModule,
    ContentModule,
    NotificationsModule,
    MailModule,
    ...ADMIN_MONITORED_QUEUES.map((name) => BullModule.registerQueue({ name })),
  ],
  controllers: [
    AdminAccessController,
    AdminUsersController,
    AdminWorkspacesController,
    AdminDashboardController,
    AdminBillingController,
    AdminTemplateCategoryController,
    AdminTemplatePurchaseController,
    AdminMarketplaceCommissionController,
    AdminMarketplaceSalesController,
    AdminTemplatesController,
    AdminPublishedSitesController,
    AdminActivitiesController,
    AdminSessionsController,
    AdminLoginAttemptsController,
    AdminActionsController,
    AdminLimitRequestsController,
    AdminAiController,
    AdminNotificationsController,
    AdminJobsController,
  ],
  providers: [
    LimitRequestNotifier,
    {
      provide: ADMIN_TYPES.ports.LimitRequestStore,
      useClass: TypeOrmAdminLimitRequestStore,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminLimitRequestsHandler,
      useClass: ListAdminLimitRequestsHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ApproveAdminLimitRequestHandler,
      useClass: ApproveAdminLimitRequestHandler,
    },
    {
      provide: ADMIN_TYPES.applications.RejectAdminLimitRequestHandler,
      useClass: RejectAdminLimitRequestHandler,
    },
    {
      provide: ADMIN_TYPES.applications.RevokeAdminLimitRequestHandler,
      useClass: RevokeAdminLimitRequestHandler,
    },
    {
      provide: ADMIN_TYPES.ports.UserReader,
      useClass: TypeOrmAdminUserReader,
    },
    {
      provide: ADMIN_TYPES.ports.WorkspaceReader,
      useClass: TypeOrmAdminWorkspaceReader,
    },
    {
      provide: ADMIN_TYPES.ports.UserWriter,
      useClass: TypeOrmAdminUserWriter,
    },
    {
      provide: ADMIN_TYPES.ports.DashboardReader,
      useClass: TypeOrmAdminDashboardReader,
    },
    {
      provide: ADMIN_TYPES.ports.TrendReader,
      useClass: TypeOrmAdminTrendReader,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminDashboardTrendHandler,
      useClass: GetAdminDashboardTrendHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminBillingRevenueTrendHandler,
      useClass: GetAdminBillingRevenueTrendHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminMarketplaceSalesTrendHandler,
      useClass: GetAdminMarketplaceSalesTrendHandler,
    },
    {
      provide: ADMIN_TYPES.ports.BillingReader,
      useClass: TypeOrmAdminBillingReader,
    },
    {
      provide: ADMIN_TYPES.ports.MarketplaceSalesReader,
      useClass: TypeOrmAdminMarketplaceSalesReader,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminMarketplaceSalesOverviewHandler,
      useClass: GetAdminMarketplaceSalesOverviewHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminMarketplaceSalesHandler,
      useClass: ListAdminMarketplaceSalesHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminReconciliationPurchasesHandler,
      useClass: ListAdminReconciliationPurchasesHandler,
    },
    {
      provide: ADMIN_TYPES.ports.TemplateReader,
      useClass: TypeOrmAdminTemplateReader,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminTemplatesOverviewHandler,
      useClass: GetAdminTemplatesOverviewHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminTemplatesHandler,
      useClass: ListAdminTemplatesHandler,
    },
    {
      provide: ADMIN_TYPES.ports.PublishedSiteReader,
      useClass: TypeOrmAdminPublishedSiteReader,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminPublishedSitesOverviewHandler,
      useClass: GetAdminPublishedSitesOverviewHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminPublishedSitesHandler,
      useClass: ListAdminPublishedSitesHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminPublishedSiteHandler,
      useClass: GetAdminPublishedSiteHandler,
    },
    {
      provide: ADMIN_TYPES.ports.PublishedSiteWriter,
      useClass: TypeOrmAdminPublishedSiteWriter,
    },
    {
      provide: ADMIN_TYPES.applications.DisableAdminPublishedSiteHandler,
      useClass: DisableAdminPublishedSiteHandler,
    },
    {
      provide: ADMIN_TYPES.applications.RestoreAdminPublishedSiteHandler,
      useClass: RestoreAdminPublishedSiteHandler,
    },
    {
      provide: ADMIN_TYPES.ports.ActivityReader,
      useClass: TypeOrmAdminActivityReader,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminActivitiesHandler,
      useClass: ListAdminActivitiesHandler,
    },
    {
      provide: ADMIN_TYPES.ports.SessionReader,
      useClass: TypeOrmAdminSessionReader,
    },
    {
      provide: ADMIN_TYPES.ports.AiReader,
      useClass: TypeOrmAdminAiReader,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminAiOverviewHandler,
      useClass: GetAdminAiOverviewHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminAiGenerationsHandler,
      useClass: ListAdminAiGenerationsHandler,
    },
    {
      provide: ADMIN_TYPES.ports.NotificationReader,
      useClass: TypeOrmAdminNotificationReader,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminNotificationOverviewHandler,
      useClass: GetAdminNotificationOverviewHandler,
    },
    {
      provide: ADMIN_TYPES.ports.QueueReader,
      useClass: BullMqAdminQueueReader,
    },
    BullMqAdminFailedJobListener,
    {
      provide: ADMIN_TYPES.applications.GetAdminJobQueuesHandler,
      useClass: GetAdminJobQueuesHandler,
    },
    {
      provide: ADMIN_TYPES.ports.FailedJobStore,
      useClass: BullMqAdminFailedJobStore,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminFailedJobsHandler,
      useClass: ListAdminFailedJobsHandler,
    },
    {
      provide: ADMIN_TYPES.applications.RetryAdminFailedJobHandler,
      useClass: RetryAdminFailedJobHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminSessionsOverviewHandler,
      useClass: GetAdminSessionsOverviewHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminSessionsHandler,
      useClass: ListAdminSessionsHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminUserIpHistoryHandler,
      useClass: GetAdminUserIpHistoryHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminLoginAttemptsHandler,
      useClass: ListAdminLoginAttemptsHandler,
    },
    {
      provide: ADMIN_TYPES.ports.SessionWriter,
      useClass: TypeOrmAdminSessionWriter,
    },
    {
      provide: ADMIN_TYPES.applications.RevokeAdminSessionHandler,
      useClass: RevokeAdminSessionHandler,
    },
    {
      provide: ADMIN_TYPES.applications.RevokeAdminUserSessionsHandler,
      useClass: RevokeAdminUserSessionsHandler,
    },
    {
      provide: ADMIN_TYPES.ports.ActionRecorder,
      useClass: TypeOrmAdminActionRecorder,
    },
    {
      provide: ADMIN_TYPES.ports.ActionReader,
      useClass: TypeOrmAdminActionReader,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminActionsHandler,
      useClass: ListAdminActionsHandler,
    },
    {
      provide: ADMIN_TYPES.ports.BillingWebhookReader,
      useClass: TypeOrmAdminBillingWebhookReader,
    },
    {
      provide: ADMIN_TYPES.ports.BillingPlanReader,
      useClass: TypeOrmAdminBillingPlanReader,
    },
    {
      provide: ADMIN_TYPES.ports.BillingPlanWriter,
      useClass: TypeOrmAdminBillingPlanWriter,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminAccessHandler,
      useClass: GetAdminAccessHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminAccessRolesHandler,
      useClass: ListAdminAccessRolesHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminUserHandler,
      useClass: GetAdminUserHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminUsersHandler,
      useClass: ListAdminUsersHandler,
    },
    {
      provide: ADMIN_TYPES.applications.UpdateAdminUserRoleHandler,
      useClass: UpdateAdminUserRoleHandler,
    },
    {
      provide: ADMIN_TYPES.applications.InviteAdminUserHandler,
      useClass: InviteAdminUserHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ResendAdminInvitationHandler,
      useClass: ResendAdminInvitationHandler,
    },
    {
      provide: ADMIN_TYPES.applications.UpdateAdminUserStatusHandler,
      useClass: UpdateAdminUserStatusHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminWorkspacesHandler,
      useClass: ListAdminWorkspacesHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminWorkspaceHandler,
      useClass: GetAdminWorkspaceHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminWorkspaceUsageHandler,
      useClass: GetAdminWorkspaceUsageHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminWorkspaceMembersHandler,
      useClass: ListAdminWorkspaceMembersHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminUserWorkspacesHandler,
      useClass: ListAdminUserWorkspacesHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminWorkspaceTeamspacesHandler,
      useClass: ListAdminWorkspaceTeamspacesHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminWorkspacePagesHandler,
      useClass: ListAdminWorkspacePagesHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminDashboardOverviewHandler,
      useClass: GetAdminDashboardOverviewHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminBillingOverviewHandler,
      useClass: GetAdminBillingOverviewHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminBillingSubscriptionsHandler,
      useClass: ListAdminBillingSubscriptionsHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminBillingPaymentOrdersHandler,
      useClass: ListAdminBillingPaymentOrdersHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminBillingWebhookEventsHandler,
      useClass: ListAdminBillingWebhookEventsHandler,
    },
    {
      provide: ADMIN_TYPES.applications.ListAdminBillingPlansHandler,
      useClass: ListAdminBillingPlansHandler,
    },
    {
      provide: ADMIN_TYPES.applications.GetAdminBillingPlanHandler,
      useClass: GetAdminBillingPlanHandler,
    },
    {
      provide: ADMIN_TYPES.applications.UpdateAdminBillingPlanHandler,
      useClass: UpdateAdminBillingPlanHandler,
    },
    {
      provide: ADMIN_TYPES.applications.UpdateAdminBillingPlanPricingHandler,
      useClass: UpdateAdminBillingPlanPricingHandler,
    },
    {
      provide: ADMIN_TYPES.services.AdminAuthorizationService,
      useClass: AdminAuthorizationService,
    },
    AdminPermissionGuard,
  ],
})
export class AdminModule {}
