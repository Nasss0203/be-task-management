import { Inject, Injectable } from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminDashboardTrendResponseDto } from '../../dto/response/admin-trend.response.dto';
import type { AdminTrendReader } from '../../ports/admin-trend-reader.port';
import { sumTrendDays } from '../admin-trend-totals';
import { adminAiPeriodStart } from '../get-admin-ai-overview/admin-ai-period';
import { GetAdminDashboardTrendQuery } from './get-admin-dashboard-trend.query';

@Injectable()
export class GetAdminDashboardTrendHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.TrendReader)
    private readonly trendReader: AdminTrendReader,
  ) {}

  async execute(
    query: GetAdminDashboardTrendQuery,
  ): Promise<AdminDashboardTrendResponseDto> {
    const since = adminAiPeriodStart(query.days, new Date());
    const byDay = await this.trendReader.dashboardByDay(since);

    return {
      days: query.days,
      since,
      totals: sumTrendDays(byDay, ['newUsers', 'newWorkspaces', 'newPages']),
      byDay,
    };
  }
}
