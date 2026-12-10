import type { AdminChangeKind } from 'src/shared/application/ports/realtime-publisher.port';

export const ADMIN_TABLES_BY_KIND: Readonly<
  Record<AdminChangeKind, readonly string[]>
> = {
  users: [
    'users',
    'user_profiles',
    'user_auth_identities',
    'workspace_members',
  ],
  workspaces: [
    'workspaces',
    'workspace_members',
    'workspace_invites',
    'teamspaces',
    'teamspace_members',
    'teamspace_invitations',
    'pages',
    'workspace_exports',
  ],
  security: ['refresh_tokens', 'login_attempts', 'admin_actions'],
  activities: ['activities'],
  billing: [
    'billing_plans',
    'billing_plan_prices',
    'billing_plan_features',
    'billing_features',
    'billing_usage',
    'billing_webhook_events',
    'payment_orders',
    'payment_transactions',
    'workspace_subscriptions',
    'marketplace_commission_rates',
    'marketplace_webhook_events',
  ],
  'limit-requests': ['workspace_limit_requests'],
  templates: [
    'page_templates',
    'page_template_versions',
    'template_categories',
    'template_listings',
    'template_listing_categories',
    'template_listing_tags',
    'template_likes',
    'template_reviews',
    'template_purchases',
    'template_entitlements',
    'template_marketplace_releases',
    'creator_profiles',
  ],
  'published-sites': ['published_sites', 'page_publications'],
  notifications: ['notifications', 'slack_deliveries'],
  jobs: [],
};

const kindsByTable = new Map<string, AdminChangeKind[]>();
for (const [kind, tables] of Object.entries(ADMIN_TABLES_BY_KIND)) {
  for (const table of tables) {
    kindsByTable.set(table, [
      ...(kindsByTable.get(table) ?? []),
      kind as AdminChangeKind,
    ]);
  }
}

export const ADMIN_KINDS_BY_TABLE: ReadonlyMap<
  string,
  readonly AdminChangeKind[]
> = kindsByTable;
