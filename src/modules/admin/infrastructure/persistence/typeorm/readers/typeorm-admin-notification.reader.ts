import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  ADMIN_SLACK_ERROR_LENGTH,
  type AdminNotificationDayCount,
  type AdminNotificationOverviewData,
  type AdminNotificationReader,
  type AdminNotificationSenderCount,
  type AdminNotificationTotals,
  type AdminNotificationTypeCount,
  type AdminNotificationWorkspaceCount,
  type AdminSlackFailure,
  type AdminSlackStatusCount,
} from '../../../../application/ports/admin-notification-reader.port';

type Numeric = number | string;

const TOP_LIMIT = 5;
const SLACK_FAILURE_LIMIT = 10;

const LOCAL_SINCE = `($1::timestamptz AT TIME ZONE current_setting('TimeZone'))`;

const toNumber = (value: Numeric | null | undefined): number =>
  value === null || value === undefined ? 0 : Number(value);

@Injectable()
export class TypeOrmAdminNotificationReader implements AdminNotificationReader {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(since: Date): Promise<AdminNotificationOverviewData> {
    return {
      totals: await this.countTotals(since),
      byDay: await this.countByDay(since),
      byType: await this.countByType(since),
      bySender: await this.countBySender(since),
      topWorkspaces: await this.topWorkspaces(since),
      slackByStatus: await this.countSlackByStatus(since),
      slackRecentFailures: await this.recentSlackFailures(since),
    };
  }

  private async countTotals(since: Date): Promise<AdminNotificationTotals> {
    const rows = await this.dataSource.query<
      Array<{
        total: Numeric;
        read: Numeric;
        archived: Numeric;
        receivers: Numeric;
      }>
    >(
      `
        SELECT
          COUNT(*)::int AS total,
          COUNT(read_at)::int AS read,
          COUNT(archived_at)::int AS archived,
          COUNT(DISTINCT receiver_id)::int AS receivers
        FROM notifications
        WHERE created_at >= ${LOCAL_SINCE}
      `,
      [since],
    );
    const row = rows[0];

    return {
      total: toNumber(row?.total),
      read: toNumber(row?.read),
      archived: toNumber(row?.archived),
      receivers: toNumber(row?.receivers),
    };
  }

  private async countByDay(since: Date): Promise<AdminNotificationDayCount[]> {
    const rows = await this.dataSource.query<
      Array<{ date: string; total: Numeric; read: Numeric }>
    >(
      `
        SELECT
          to_char(day, 'YYYY-MM-DD') AS date,
          COUNT(notification.id)::int AS total,
          COUNT(notification.read_at)::int AS read
        FROM generate_series(
          ($1::timestamptz AT TIME ZONE 'UTC')::date,
          (now() AT TIME ZONE 'UTC')::date,
          interval '1 day'
        ) AS day
        LEFT JOIN notifications notification
          ON notification.created_at >= ((day AT TIME ZONE 'UTC') AT TIME ZONE current_setting('TimeZone'))
          AND notification.created_at < (((day + interval '1 day') AT TIME ZONE 'UTC') AT TIME ZONE current_setting('TimeZone'))
        GROUP BY day
        ORDER BY day
      `,
      [since],
    );

    return rows.map((row) => ({
      date: row.date,
      total: toNumber(row.total),
      read: toNumber(row.read),
    }));
  }

  private async countByType(
    since: Date,
  ): Promise<AdminNotificationTypeCount[]> {
    const rows = await this.dataSource.query<
      Array<{ type: string; total: Numeric; read: Numeric }>
    >(
      `
        SELECT
          type,
          COUNT(*)::int AS total,
          COUNT(read_at)::int AS read
        FROM notifications
        WHERE created_at >= ${LOCAL_SINCE}
        GROUP BY type
        ORDER BY total DESC, type
      `,
      [since],
    );

    return rows.map((row) => ({
      type: row.type,
      total: toNumber(row.total),
      read: toNumber(row.read),
    }));
  }

  private async countBySender(
    since: Date,
  ): Promise<AdminNotificationSenderCount[]> {
    const rows = await this.dataSource.query<
      Array<{ senderType: string; total: Numeric }>
    >(
      `
        SELECT
          sender_type::text AS "senderType",
          COUNT(*)::int AS total
        FROM notifications
        WHERE created_at >= ${LOCAL_SINCE}
        GROUP BY sender_type
        ORDER BY total DESC
      `,
      [since],
    );

    return rows.map((row) => ({
      senderType: row.senderType,
      total: toNumber(row.total),
    }));
  }

  private async topWorkspaces(
    since: Date,
  ): Promise<AdminNotificationWorkspaceCount[]> {
    const rows = await this.dataSource.query<
      Array<{ workspaceId: string | null; name: string | null; total: Numeric }>
    >(
      `
        SELECT
          notification.workspace_id AS "workspaceId",
          notification_workspace.name,
          COUNT(*)::int AS total
        FROM notifications notification
        LEFT JOIN workspaces notification_workspace
          ON notification_workspace.id = notification.workspace_id
        WHERE notification.created_at >= ${LOCAL_SINCE}
        GROUP BY notification.workspace_id, notification_workspace.name
        ORDER BY total DESC, notification_workspace.name
        LIMIT ${TOP_LIMIT}
      `,
      [since],
    );

    return rows.map((row) => ({
      workspaceId: row.workspaceId,
      name: row.name,
      total: toNumber(row.total),
    }));
  }

  private async countSlackByStatus(
    since: Date,
  ): Promise<AdminSlackStatusCount[]> {
    const rows = await this.dataSource.query<
      Array<{ status: string; count: Numeric }>
    >(
      `
        SELECT status, COUNT(*)::int AS count
        FROM slack_deliveries
        WHERE created_at >= $1
        GROUP BY status
        ORDER BY count DESC
      `,
      [since],
    );

    return rows.map((row) => ({
      status: row.status,
      count: toNumber(row.count),
    }));
  }

  private async recentSlackFailures(since: Date): Promise<AdminSlackFailure[]> {
    const rows = await this.dataSource.query<
      Array<{
        notificationType: string;
        error: string | null;
        attempts: Numeric;
        createdAt: Date | string;
      }>
    >(
      `
        SELECT
          notification_type AS "notificationType",
          left(error, ${ADMIN_SLACK_ERROR_LENGTH}) AS error,
          attempts,
          created_at AS "createdAt"
        FROM slack_deliveries
        WHERE created_at >= $1
          AND status = 'FAILED'
        ORDER BY created_at DESC
        LIMIT ${SLACK_FAILURE_LIMIT}
      `,
      [since],
    );

    return rows.map((row) => ({
      notificationType: row.notificationType,
      error: row.error,
      attempts: toNumber(row.attempts),
      createdAt: new Date(row.createdAt),
    }));
  }
}
