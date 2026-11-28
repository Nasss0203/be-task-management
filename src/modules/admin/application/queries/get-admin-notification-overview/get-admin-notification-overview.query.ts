import type { AdminAiPeriodDays } from '../../ports/admin-ai-reader.port';

export class GetAdminNotificationOverviewQuery {
  constructor(public readonly days: AdminAiPeriodDays) {}
}
