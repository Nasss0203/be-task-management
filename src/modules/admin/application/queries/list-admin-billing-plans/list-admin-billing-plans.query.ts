import type { BillingInterval } from 'src/modules/billing/domain/constants/billing-interval.constant';

export class ListAdminBillingPlansQuery {
  constructor(
    public readonly page: number,
    public readonly limit: number,
    public readonly search?: string,
    public readonly isActive?: boolean,
    public readonly isPublic?: boolean,
    public readonly billingInterval?: BillingInterval,
  ) {}
}
