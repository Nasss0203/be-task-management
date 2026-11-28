import type {
  AdminBillingRevenueTrendDay,
  AdminDashboardTrendDay,
  AdminMarketplaceSalesTrendDay,
} from '../../ports/admin-trend-reader.port';

export class AdminDashboardTrendResponseDto {
  days: number;
  since: Date;
  totals: Omit<AdminDashboardTrendDay, 'date'>;
  byDay: AdminDashboardTrendDay[];
}

export class AdminBillingRevenueTrendResponseDto {
  days: number;
  since: Date;
  currency: string;
  totals: Omit<AdminBillingRevenueTrendDay, 'date'>;
  byDay: AdminBillingRevenueTrendDay[];
}

export class AdminMarketplaceSalesTrendResponseDto {
  days: number;
  since: Date;
  currency: string;
  totals: Omit<AdminMarketplaceSalesTrendDay, 'date'>;
  byDay: AdminMarketplaceSalesTrendDay[];
}
