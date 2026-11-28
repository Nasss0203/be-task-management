import { Inject, Injectable } from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminMarketplaceSalesTrendResponseDto } from '../../dto/response/admin-trend.response.dto';
import type { AdminTrendReader } from '../../ports/admin-trend-reader.port';
import { sumTrendDays } from '../admin-trend-totals';
import { adminAiPeriodStart } from '../get-admin-ai-overview/admin-ai-period';
import { GetAdminMarketplaceSalesTrendQuery } from './get-admin-marketplace-sales-trend.query';

@Injectable()
export class GetAdminMarketplaceSalesTrendHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.TrendReader)
    private readonly trendReader: AdminTrendReader,
  ) {}

  async execute(
    query: GetAdminMarketplaceSalesTrendQuery,
  ): Promise<AdminMarketplaceSalesTrendResponseDto> {
    const since = adminAiPeriodStart(query.days, new Date());
    const byDay = await this.trendReader.marketplaceSalesByDay(since);

    return {
      days: query.days,
      since,
      currency: 'VND',
      totals: sumTrendDays(byDay, ['grossSales', 'platformFees', 'orders']),
      byDay,
    };
  }
}
