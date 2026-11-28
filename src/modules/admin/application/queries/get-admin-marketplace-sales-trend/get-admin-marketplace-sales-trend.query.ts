import type { AdminAiPeriodDays } from '../../ports/admin-ai-reader.port';

export class GetAdminMarketplaceSalesTrendQuery {
  constructor(public readonly days: AdminAiPeriodDays) {}
}
