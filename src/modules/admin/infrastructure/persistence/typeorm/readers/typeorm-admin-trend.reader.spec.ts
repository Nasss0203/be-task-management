import type { DataSource } from 'typeorm';

import { TypeOrmAdminTrendReader } from './typeorm-admin-trend.reader';

function createReader(rows: unknown[]) {
  const query = jest
    .fn<Promise<unknown>, [string, unknown[]]>()
    .mockResolvedValue(rows);
  const dataSource = { query } as unknown as DataSource;

  return { reader: new TypeOrmAdminTrendReader(dataSource), query };
}

const since = new Date('2026-11-01T00:00:00.000Z');
const LOCAL_SINCE = `($1::timestamptz AT TIME ZONE current_setting('TimeZone'))`;

describe('TypeOrmAdminTrendReader', () => {
  it('maps dashboard rows and compares local created_at with the UTC start', async () => {
    const { reader, query } = createReader([
      { date: '2026-11-01', newUsers: '2', newWorkspaces: '1', newPages: '5' },
    ]);

    const result = await reader.dashboardByDay(since);
    const [sql, parameters] = query.mock.calls[0];

    expect(parameters).toEqual([since]);
    expect(result).toEqual([
      { date: '2026-11-01', newUsers: 2, newWorkspaces: 1, newPages: 5 },
    ]);
    expect(sql.split(LOCAL_SINCE)).toHaveLength(4);
    expect(sql).toContain('FROM users');
    expect(sql).toContain('FROM workspaces');
    expect(sql).toContain('FROM pages');
    expect(sql).toContain('generate_series');
  });

  it('sums only paid VND payment orders by paid_at and counts failed orders', async () => {
    const { reader, query } = createReader([
      {
        date: '2026-11-01',
        paidRevenue: '249000',
        paidOrders: '1',
        failedOrders: '2',
      },
    ]);

    const result = await reader.billingRevenueByDay(since);
    const [sql] = query.mock.calls[0];

    expect(result).toEqual([
      {
        date: '2026-11-01',
        paidRevenue: 249000,
        paidOrders: 1,
        failedOrders: 2,
      },
    ]);
    expect(sql).toContain(`status = 'PAID'`);
    expect(sql).toContain(`currency = 'VND'`);
    expect(sql).toContain('paid_at >= $1');
    expect(sql).not.toContain(LOCAL_SINCE);
  });

  it('sums paid template purchases and platform fees by paid_at', async () => {
    const { reader, query } = createReader([
      { date: '2026-11-01', grossSales: '0', platformFees: '0', orders: '0' },
    ]);

    const result = await reader.marketplaceSalesByDay(since);
    const [sql] = query.mock.calls[0];

    expect(result).toEqual([
      { date: '2026-11-01', grossSales: 0, platformFees: 0, orders: 0 },
    ]);
    expect(sql).toContain('FROM template_purchases');
    expect(sql).toContain(`status = 'PAID'`);
    expect(sql).not.toContain(LOCAL_SINCE);
  });
});
