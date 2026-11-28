import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type {
  AdminBillingRevenueTrendDay,
  AdminDashboardTrendDay,
  AdminMarketplaceSalesTrendDay,
  AdminTrendReader,
} from '../../../../application/ports/admin-trend-reader.port';

type Numeric = number | string;

const LOCAL_SINCE = `($1::timestamptz AT TIME ZONE current_setting('TimeZone'))`;

const UTC_DAYS = `
  days AS (
    SELECT day::date AS day
    FROM generate_series(
      ($1::timestamptz AT TIME ZONE 'UTC')::date,
      (now() AT TIME ZONE 'UTC')::date,
      interval '1 day'
    ) AS day
  )
`;

const localUtcDay = (column: string) =>
  `((${column} AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'UTC')::date`;

const utcDay = (column: string) => `(${column} AT TIME ZONE 'UTC')::date`;

const toNumber = (value: Numeric | null | undefined): number =>
  value === null || value === undefined ? 0 : Number(value);

@Injectable()
export class TypeOrmAdminTrendReader implements AdminTrendReader {
  constructor(private readonly dataSource: DataSource) {}

  async dashboardByDay(since: Date): Promise<AdminDashboardTrendDay[]> {
    const rows = await this.dataSource.query<
      Array<{
        date: string;
        newUsers: Numeric;
        newWorkspaces: Numeric;
        newPages: Numeric;
      }>
    >(
      `
        WITH ${UTC_DAYS},
        new_users AS (
          SELECT ${localUtcDay('created_at')} AS day, COUNT(*)::int AS total
          FROM users
          WHERE deleted_at IS NULL
            AND created_at >= ${LOCAL_SINCE}
          GROUP BY 1
        ),
        new_workspaces AS (
          SELECT ${localUtcDay('created_at')} AS day, COUNT(*)::int AS total
          FROM workspaces
          WHERE created_at >= ${LOCAL_SINCE}
          GROUP BY 1
        ),
        new_pages AS (
          SELECT ${localUtcDay('created_at')} AS day, COUNT(*)::int AS total
          FROM pages
          WHERE deleted_at IS NULL
            AND created_at >= ${LOCAL_SINCE}
          GROUP BY 1
        )
        SELECT
          to_char(days.day, 'YYYY-MM-DD') AS date,
          COALESCE(new_users.total, 0) AS "newUsers",
          COALESCE(new_workspaces.total, 0) AS "newWorkspaces",
          COALESCE(new_pages.total, 0) AS "newPages"
        FROM days
        LEFT JOIN new_users ON new_users.day = days.day
        LEFT JOIN new_workspaces ON new_workspaces.day = days.day
        LEFT JOIN new_pages ON new_pages.day = days.day
        ORDER BY days.day
      `,
      [since],
    );

    return rows.map((row) => ({
      date: row.date,
      newUsers: toNumber(row.newUsers),
      newWorkspaces: toNumber(row.newWorkspaces),
      newPages: toNumber(row.newPages),
    }));
  }

  async billingRevenueByDay(
    since: Date,
  ): Promise<AdminBillingRevenueTrendDay[]> {
    const rows = await this.dataSource.query<
      Array<{
        date: string;
        paidRevenue: Numeric;
        paidOrders: Numeric;
        failedOrders: Numeric;
      }>
    >(
      `
        WITH ${UTC_DAYS},
        paid AS (
          SELECT
            ${utcDay('paid_at')} AS day,
            COALESCE(SUM(amount), 0)::text AS revenue,
            COUNT(*)::int AS total
          FROM payment_orders
          WHERE status = 'PAID'
            AND currency = 'VND'
            AND paid_at >= $1
          GROUP BY 1
        ),
        failed AS (
          SELECT ${utcDay('created_at')} AS day, COUNT(*)::int AS total
          FROM payment_orders
          WHERE created_at >= $1
            AND (
              status IN ('FAILED', 'EXPIRED')
              OR (
                status = 'PENDING'
                AND expires_at IS NOT NULL
                AND expires_at <= CURRENT_TIMESTAMP
              )
            )
          GROUP BY 1
        )
        SELECT
          to_char(days.day, 'YYYY-MM-DD') AS date,
          COALESCE(paid.revenue, '0') AS "paidRevenue",
          COALESCE(paid.total, 0) AS "paidOrders",
          COALESCE(failed.total, 0) AS "failedOrders"
        FROM days
        LEFT JOIN paid ON paid.day = days.day
        LEFT JOIN failed ON failed.day = days.day
        ORDER BY days.day
      `,
      [since],
    );

    return rows.map((row) => ({
      date: row.date,
      paidRevenue: toNumber(row.paidRevenue),
      paidOrders: toNumber(row.paidOrders),
      failedOrders: toNumber(row.failedOrders),
    }));
  }

  async marketplaceSalesByDay(
    since: Date,
  ): Promise<AdminMarketplaceSalesTrendDay[]> {
    const rows = await this.dataSource.query<
      Array<{
        date: string;
        grossSales: Numeric;
        platformFees: Numeric;
        orders: Numeric;
      }>
    >(
      `
        WITH ${UTC_DAYS},
        paid AS (
          SELECT
            ${utcDay('paid_at')} AS day,
            COALESCE(SUM(amount), 0)::text AS gross,
            COALESCE(SUM(platform_fee_amount), 0)::text AS fees,
            COUNT(*)::int AS total
          FROM template_purchases
          WHERE status = 'PAID'
            AND paid_at >= $1
          GROUP BY 1
        )
        SELECT
          to_char(days.day, 'YYYY-MM-DD') AS date,
          COALESCE(paid.gross, '0') AS "grossSales",
          COALESCE(paid.fees, '0') AS "platformFees",
          COALESCE(paid.total, 0) AS "orders"
        FROM days
        LEFT JOIN paid ON paid.day = days.day
        ORDER BY days.day
      `,
      [since],
    );

    return rows.map((row) => ({
      date: row.date,
      grossSales: toNumber(row.grossSales),
      platformFees: toNumber(row.platformFees),
      orders: toNumber(row.orders),
    }));
  }
}
