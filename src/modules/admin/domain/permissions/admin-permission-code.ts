export const ADMIN_PERMISSIONS = {
  ACCESS_READ: 'admin.access.read',

  // Users
  USERS_READ: 'admin.users.read',
  USERS_STATUS_UPDATE: 'admin.users.status.update',
  USERS_ROLE_UPDATE: 'admin.users.role.update',

  // Workspaces
  WORKSPACES_READ: 'admin.workspaces.read',

  // Dashboard
  DASHBOARD_READ: 'admin.dashboard.read',

  // Billing
  BILLING_READ: 'admin.billing.read',
  BILLING_UPDATE: 'admin.billing.update',

  // Published sites
  SITES_READ: 'admin.sites.read',
  SITES_MODERATE: 'admin.sites.moderate',

  // Audit
  AUDIT_READ: 'admin.audit.read',
  SESSIONS_REVOKE: 'admin.sessions.revoke',

  // Templates
  TEMPLATES_READ: 'admin.templates.read',
  AI_READ: 'admin.ai.read',
  NOTIFICATIONS_READ: 'admin.notifications.read',
  JOBS_READ: 'admin.jobs.read',
  JOBS_RETRY: 'admin.jobs.retry',

  // Template Categories
  TEMPLATE_CATEGORIES_CREATE: 'admin.template-categories.create',
  TEMPLATE_CATEGORIES_READ: 'admin.template-categories.read',
  TEMPLATE_CATEGORIES_UPDATE: 'admin.template-categories.update',
} as const;

export type AdminPermissionCode =
  (typeof ADMIN_PERMISSIONS)[keyof typeof ADMIN_PERMISSIONS];
