import type { AdminAiPeriodDays } from '../../ports/admin-ai-reader.port';

export class GetAdminBillingRevenueTrendQuery {
  constructor(public readonly days: AdminAiPeriodDays) {}
}
