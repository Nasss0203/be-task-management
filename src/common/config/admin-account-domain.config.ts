const DEFAULT_ADMIN_ACCOUNT_DOMAIN = 'admin.taskmanly.app';

export const resolveAdminAccountDomain = (): string =>
  process.env.ADMIN_ACCOUNT_DOMAIN?.trim().toLowerCase() ||
  DEFAULT_ADMIN_ACCOUNT_DOMAIN;

export const isAdminAccountEmail = (email: string): boolean =>
  email.trim().toLowerCase().endsWith(`@${resolveAdminAccountDomain()}`);
