import type { AdminTrendReader } from '../../ports/admin-trend-reader.port';
import { GetAdminBillingRevenueTrendHandler } from '../get-admin-billing-revenue-trend/get-admin-billing-revenue-trend.handler';
import { GetAdminBillingRevenueTrendQuery } from '../get-admin-billing-revenue-trend/get-admin-billing-revenue-trend.query';
import { GetAdminMarketplaceSalesTrendHandler } from '../get-admin-marketplace-sales-trend/get-admin-marketplace-sales-trend.handler';
import { GetAdminMarketplaceSalesTrendQuery } from '../get-admin-marketplace-sales-trend/get-admin-marketplace-sales-trend.query';
import { GetAdminDashboardTrendHandler } from './get-admin-dashboard-trend.handler';
import { GetAdminDashboardTrendQuery } from './get-admin-dashboard-trend.query';

function createReader(partial: Partial<AdminTrendReader>) {
  return {
    dashboardByDay: jest.fn().mockResolvedValue([]),
    billingRevenueByDay: jest.fn().mockResolvedValue([]),
    marketplaceSalesByDay: jest.fn().mockResolvedValue([]),
    ...partial,
  } as jest.Mocked<AdminTrendReader>;
}

describe('admin trend handlers', () => {
  beforeEach(() =>
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T09:30:00.000Z')),
  );
  afterEach(() => jest.useRealTimers());

  it('dashboard: starts at UTC midnight days - 1 ago and totals every day', async () => {
    const dashboardByDay = jest.fn().mockResolvedValue([
      { date: '2026-11-22', newUsers: 1, newWorkspaces: 0, newPages: 3 },
      { date: '2026-11-23', newUsers: 2, newWorkspaces: 1, newPages: 0 },
    ]);
    const reader = createReader({ dashboardByDay });

    const result = await new GetAdminDashboardTrendHandler(reader).execute(
      new GetAdminDashboardTrendQuery(7),
    );

    expect(dashboardByDay).toHaveBeenCalledWith(
      new Date('2026-11-22T00:00:00.000Z'),
    );
    expect(result.days).toBe(7);
    expect(result.totals).toEqual({
      newUsers: 3,
      newWorkspaces: 1,
      newPages: 3,
    });
  });

  it('billing: totals revenue and orders in VND', async () => {
    const billingRevenueByDay = jest.fn().mockResolvedValue([
      {
        date: '2026-11-27',
        paidRevenue: 249000,
        paidOrders: 1,
        failedOrders: 0,
      },
      {
        date: '2026-11-28',
        paidRevenue: 99000,
        paidOrders: 1,
        failedOrders: 2,
      },
    ]);
    const reader = createReader({ billingRevenueByDay });

    const result = await new GetAdminBillingRevenueTrendHandler(reader).execute(
      new GetAdminBillingRevenueTrendQuery(30),
    );

    expect(billingRevenueByDay).toHaveBeenCalledWith(
      new Date('2026-10-30T00:00:00.000Z'),
    );
    expect(result.currency).toBe('VND');
    expect(result.totals).toEqual({
      paidRevenue: 348000,
      paidOrders: 2,
      failedOrders: 2,
    });
  });

  it('marketplace: returns zero totals when no day has sales', async () => {
    const reader = createReader({
      marketplaceSalesByDay: jest
        .fn()
        .mockResolvedValue([
          { date: '2026-11-28', grossSales: 0, platformFees: 0, orders: 0 },
        ]),
    });

    const result = await new GetAdminMarketplaceSalesTrendHandler(
      reader,
    ).execute(new GetAdminMarketplaceSalesTrendQuery(90));

    expect(result.since).toEqual(new Date('2026-08-31T00:00:00.000Z'));
    expect(result.totals).toEqual({
      grossSales: 0,
      platformFees: 0,
      orders: 0,
    });
    expect(result.byDay).toHaveLength(1);
  });
});
