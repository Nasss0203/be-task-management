export const ADMIN_TYPES = {
  ports: {
    DashboardReader: Symbol('AdminDashboardReader'),
    UserReader: Symbol('AdminUserReader'),
    UserWriter: Symbol('AdminUserWriter'),
    WorkspaceReader: Symbol('AdminWorkspaceReader'),
    WorkspaceWriter: Symbol('AdminWorkspaceWriter'),
    BillingReader: Symbol('AdminBillingReader'),
    BillingWebhookReader: Symbol('AdminBillingWebhookReader'),
    BillingPlanReader: Symbol('AdminBillingPlanReader'),
    BillingPlanWriter: Symbol('AdminBillingPlanWriter'),
    MarketplaceSalesReader: Symbol('AdminMarketplaceSalesReader'),
    TemplateReader: Symbol('AdminTemplateReader'),
    PublishedSiteReader: Symbol('AdminPublishedSiteReader'),
    PublishedSiteWriter: Symbol('AdminPublishedSiteWriter'),
    ActivityReader: Symbol('AdminActivityReader'),
    SessionReader: Symbol('AdminSessionReader'),
    AiReader: Symbol('AdminAiReader'),
    NotificationReader: Symbol('AdminNotificationReader'),
    QueueReader: Symbol('AdminQueueReader'),
    FailedJobStore: Symbol('AdminFailedJobStore'),
    TrendReader: Symbol('AdminTrendReader'),
    SessionWriter: Symbol('AdminSessionWriter'),
    ActionRecorder: Symbol('AdminActionRecorder'),
    ActionReader: Symbol('AdminActionReader'),
    LimitRequestStore: Symbol('AdminLimitRequestStore'),
  },
  applications: {
    ListAdminLimitRequestsHandler: Symbol('AdminListAdminLimitRequestsHandler'),
    ApproveAdminLimitRequestHandler: Symbol(
      'AdminApproveAdminLimitRequestHandler',
    ),
    RejectAdminLimitRequestHandler: Symbol(
      'AdminRejectAdminLimitRequestHandler',
    ),
    RevokeAdminLimitRequestHandler: Symbol(
      'AdminRevokeAdminLimitRequestHandler',
    ),
    GetAdminAccessHandler: Symbol('AdminGetAdminAccessHandler'),
    ListAdminAccessRolesHandler: Symbol('AdminListAdminAccessRolesHandler'),
    GetAdminDashboardOverviewHandler: Symbol(
      'AdminGetAdminDashboardOverviewHandler',
    ),
    GetAdminDashboardTrendHandler: Symbol('AdminGetAdminDashboardTrendHandler'),
    GetAdminBillingRevenueTrendHandler: Symbol(
      'AdminGetAdminBillingRevenueTrendHandler',
    ),
    GetAdminMarketplaceSalesTrendHandler: Symbol(
      'AdminGetAdminMarketplaceSalesTrendHandler',
    ),
    ListAdminUsersHandler: Symbol('AdminListAdminUsersHandler'),
    GetAdminUserHandler: Symbol('AdminGetAdminUserHandler'),
    ListAdminUserWorkspacesHandler: Symbol(
      'AdminListAdminUserWorkspacesHandler',
    ),
    UpdateAdminUserStatusHandler: Symbol('AdminUpdateAdminUserStatusHandler'),
    UpdateAdminUserRoleHandler: Symbol('AdminUpdateAdminUserRoleHandler'),
    InviteAdminUserHandler: Symbol('AdminInviteAdminUserHandler'),
    ResendAdminInvitationHandler: Symbol('AdminResendAdminInvitationHandler'),
    ListAdminWorkspacesHandler: Symbol('AdminListAdminWorkspacesHandler'),
    GetAdminWorkspaceHandler: Symbol('AdminGetAdminWorkspaceHandler'),
    GetAdminWorkspaceUsageHandler: Symbol('AdminGetAdminWorkspaceUsageHandler'),
    ListAdminWorkspaceMembersHandler: Symbol(
      'AdminListAdminWorkspaceMembersHandler',
    ),
    ListAdminWorkspaceTeamspacesHandler: Symbol(
      'AdminListAdminWorkspaceTeamspacesHandler',
    ),
    ListAdminWorkspacePagesHandler: Symbol(
      'AdminListAdminWorkspacePagesHandler',
    ),
    GetAdminBillingOverviewHandler: Symbol(
      'AdminGetAdminBillingOverviewHandler',
    ),
    ListAdminBillingSubscriptionsHandler: Symbol(
      'AdminListAdminBillingSubscriptionsHandler',
    ),
    ListAdminBillingPaymentOrdersHandler: Symbol(
      'AdminListAdminBillingPaymentOrdersHandler',
    ),
    ListAdminBillingWebhookEventsHandler: Symbol(
      'AdminListAdminBillingWebhookEventsHandler',
    ),
    ListAdminBillingPlansHandler: Symbol('AdminListAdminBillingPlansHandler'),
    GetAdminBillingPlanHandler: Symbol('AdminGetAdminBillingPlanHandler'),
    UpdateAdminBillingPlanHandler: Symbol('AdminUpdateAdminBillingPlanHandler'),
    UpdateAdminBillingPlanPricingHandler: Symbol(
      'AdminUpdateAdminBillingPlanPricingHandler',
    ),
    GetAdminMarketplaceSalesOverviewHandler: Symbol(
      'AdminGetAdminMarketplaceSalesOverviewHandler',
    ),
    GetAdminTemplatesOverviewHandler: Symbol(
      'AdminGetAdminTemplatesOverviewHandler',
    ),
    ListAdminTemplatesHandler: Symbol('AdminListAdminTemplatesHandler'),
    GetAdminPublishedSitesOverviewHandler: Symbol(
      'AdminGetAdminPublishedSitesOverviewHandler',
    ),
    ListAdminPublishedSitesHandler: Symbol(
      'AdminListAdminPublishedSitesHandler',
    ),
    GetAdminPublishedSiteHandler: Symbol('AdminGetAdminPublishedSiteHandler'),
    DisableAdminPublishedSiteHandler: Symbol(
      'AdminDisableAdminPublishedSiteHandler',
    ),
    RestoreAdminPublishedSiteHandler: Symbol(
      'AdminRestoreAdminPublishedSiteHandler',
    ),
    ListAdminActivitiesHandler: Symbol('AdminListAdminActivitiesHandler'),
    GetAdminSessionsOverviewHandler: Symbol(
      'AdminGetAdminSessionsOverviewHandler',
    ),
    ListAdminSessionsHandler: Symbol('AdminListAdminSessionsHandler'),
    GetAdminAiOverviewHandler: Symbol('AdminGetAdminAiOverviewHandler'),
    ListAdminAiGenerationsHandler: Symbol('AdminListAdminAiGenerationsHandler'),
    GetAdminNotificationOverviewHandler: Symbol(
      'AdminGetAdminNotificationOverviewHandler',
    ),
    GetAdminJobQueuesHandler: Symbol('AdminGetAdminJobQueuesHandler'),
    ListAdminFailedJobsHandler: Symbol('AdminListAdminFailedJobsHandler'),
    RetryAdminFailedJobHandler: Symbol('AdminRetryAdminFailedJobHandler'),
    GetAdminUserIpHistoryHandler: Symbol('AdminGetAdminUserIpHistoryHandler'),
    ListAdminLoginAttemptsHandler: Symbol('AdminListAdminLoginAttemptsHandler'),
    RevokeAdminSessionHandler: Symbol('AdminRevokeAdminSessionHandler'),
    RevokeAdminUserSessionsHandler: Symbol(
      'AdminRevokeAdminUserSessionsHandler',
    ),
    ListAdminActionsHandler: Symbol('AdminListAdminActionsHandler'),
    ListAdminMarketplaceSalesHandler: Symbol(
      'AdminListAdminMarketplaceSalesHandler',
    ),
    ListAdminReconciliationPurchasesHandler: Symbol(
      'AdminListAdminReconciliationPurchasesHandler',
    ),
  },
  services: {
    AdminAuthorizationService: Symbol('AdminAuthorizationService'),
  },
} as const;
