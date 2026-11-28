import type {
  AdminNotificationDayCount,
  AdminNotificationSenderCount,
  AdminNotificationTypeCount,
  AdminNotificationWorkspaceCount,
  AdminSlackFailure,
  AdminSlackStatusCount,
} from '../../ports/admin-notification-reader.port';

export class AdminNotificationOverviewResponseDto {
  days: number;
  since: Date;
  notifications: {
    total: number;
    read: number;
    unread: number;
    archived: number;
    readRate: number | null;
    receivers: number;
  };
  byDay: AdminNotificationDayCount[];
  byType: AdminNotificationTypeCount[];
  bySender: AdminNotificationSenderCount[];
  topWorkspaces: AdminNotificationWorkspaceCount[];
  slack: {
    total: number;
    failed: number;
    byStatus: AdminSlackStatusCount[];
    recentFailures: AdminSlackFailure[];
  };
  email: { tracked: false };
}
