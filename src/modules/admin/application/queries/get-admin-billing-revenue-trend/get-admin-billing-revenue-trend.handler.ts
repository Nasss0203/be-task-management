import { Inject, Injectable } from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminBillingRevenueTrendResponseDto } from '../../dto/response/admin-trend.response.dto';
import type { AdminTrendReader } from '../../ports/admin-trend-reader.port';
import { sumTrendDays } from '../admin-trend-totals';
import { adminAiPeriodStart } from '../get-admin-ai-overview/admin-ai-period';
import { GetAdminBillingRevenueTrendQuery } from './get-admin-billing-revenue-trend.query';

@Injectable()
export class GetAdminBillingRevenueTrendHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.TrendReader)
    private readonly trendReader: AdminTrendReader,
  ) {}

  async execute(
    query: GetAdminBillingRevenueTrendQuery,
  ): Promise<AdminBillingRevenueTrendResponseDto> {
    const since = adminAiPeriodStart(query.days, new Date());
    const byDay = await this.trendReader.billingRevenueByDay(since);

    return {
      days: query.days,
      since,
      currency: 'VND',
      totals: sumTrendDays(byDay, [
        'paidRevenue',
        'paidOrders',
        'failedOrders',
      ]),
      byDay,
    };
  }
}
