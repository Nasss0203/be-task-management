import type { AdminAiPeriodDays } from '../../ports/admin-ai-reader.port';

export class GetAdminAiOverviewQuery {
  constructor(public readonly days: AdminAiPeriodDays) {}
}
