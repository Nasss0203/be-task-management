export interface AdminDashboardTrendDay {
  date: string;
  newUsers: number;
  newWorkspaces: number;
  newPages: number;
}

export interface AdminBillingRevenueTrendDay {
  date: string;
  paidRevenue: number;
  paidOrders: number;
  failedOrders: number;
}

export interface AdminMarketplaceSalesTrendDay {
  date: string;
  grossSales: number;
  platformFees: number;
  orders: number;
}

export interface AdminTrendReader {
  dashboardByDay(since: Date): Promise<AdminDashboardTrendDay[]>;
  billingRevenueByDay(since: Date): Promise<AdminBillingRevenueTrendDay[]>;
  marketplaceSalesByDay(since: Date): Promise<AdminMarketplaceSalesTrendDay[]>;
}
