import type { AdminAiPeriodDays } from '../../ports/admin-ai-reader.port';

export class GetAdminDashboardTrendQuery {
  constructor(public readonly days: AdminAiPeriodDays) {}
}
