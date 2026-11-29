import type { AdminActionActor } from '../../../domain/audit/admin-action';

export class UpdateAdminBillingPlanPricingCommand {
  constructor(
    public readonly planId: string,
    public readonly monthlyPriceId: string,
    public readonly yearlyPriceId: string,
    public readonly monthlyAmount: number,
    public readonly yearlyDiscountBps: number,
    public readonly actor: AdminActionActor,
  ) {}
}
