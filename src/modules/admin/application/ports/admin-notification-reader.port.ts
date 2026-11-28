export const ADMIN_SLACK_ERROR_LENGTH = 200;

export interface AdminNotificationTotals {
  total: number;
  read: number;
  archived: number;
  receivers: number;
}

export interface AdminNotificationDayCount {
  date: string;
  total: number;
  read: number;
}

export interface AdminNotificationTypeCount {
  type: string;
  total: number;
  read: number;
}

export interface AdminNotificationSenderCount {
  senderType: string;
  total: number;
}

export interface AdminNotificationWorkspaceCount {
  workspaceId: string | null;
  name: string | null;
  total: number;
}

export interface AdminSlackStatusCount {
  status: string;
  count: number;
}

export interface AdminSlackFailure {
  notificationType: string;
  error: string | null;
  attempts: number;
  createdAt: Date;
}

export interface AdminNotificationOverviewData {
  totals: AdminNotificationTotals;
  byDay: AdminNotificationDayCount[];
  byType: AdminNotificationTypeCount[];
  bySender: AdminNotificationSenderCount[];
  topWorkspaces: AdminNotificationWorkspaceCount[];
  slackByStatus: AdminSlackStatusCount[];
  slackRecentFailures: AdminSlackFailure[];
}

export interface AdminNotificationReader {
  getOverview(since: Date): Promise<AdminNotificationOverviewData>;
}
