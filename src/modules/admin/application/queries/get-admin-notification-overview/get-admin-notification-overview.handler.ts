import { Inject, Injectable } from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminNotificationOverviewResponseDto } from '../../dto/response/admin-notification-overview.response.dto';
import type { AdminNotificationReader } from '../../ports/admin-notification-reader.port';
import { adminAiPeriodStart } from '../get-admin-ai-overview/admin-ai-period';
import { GetAdminNotificationOverviewQuery } from './get-admin-notification-overview.query';

@Injectable()
export class GetAdminNotificationOverviewHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.NotificationReader)
    private readonly notificationReader: AdminNotificationReader,
  ) {}

  async execute(
    query: GetAdminNotificationOverviewQuery,
  ): Promise<AdminNotificationOverviewResponseDto> {
    const since = adminAiPeriodStart(query.days, new Date());
    const data = await this.notificationReader.getOverview(since);
    const { total, read, archived, receivers } = data.totals;

    return {
      days: query.days,
      since,
      notifications: {
        total,
        read,
        unread: total - read,
        archived,
        readRate: total === 0 ? null : read / total,
        receivers,
      },
      byDay: data.byDay,
      byType: data.byType,
      bySender: data.bySender,
      topWorkspaces: data.topWorkspaces,
      slack: {
        total: data.slackByStatus.reduce((sum, row) => sum + row.count, 0),
        failed:
          data.slackByStatus.find((row) => row.status === 'FAILED')?.count ?? 0,
        byStatus: data.slackByStatus,
        recentFailures: data.slackRecentFailures,
      },
      email: { tracked: false },
    };
  }
}
