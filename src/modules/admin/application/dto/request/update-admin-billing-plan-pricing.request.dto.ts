import { IsDivisibleBy, IsInt, IsUUID, Max, Min } from 'class-validator';
import {
  MAX_MONTHLY_AMOUNT,
  MAX_YEARLY_DISCOUNT_BPS,
  MIN_MONTHLY_AMOUNT,
  PRICE_STEP,
} from 'src/modules/billing/domain/plan-pricing';

export class UpdateAdminBillingPlanPricingRequestDto {
  @IsUUID()
  monthlyPriceId: string;

  @IsUUID()
  yearlyPriceId: string;

  @IsInt()
  @Min(MIN_MONTHLY_AMOUNT)
  @Max(MAX_MONTHLY_AMOUNT)
  @IsDivisibleBy(PRICE_STEP)
  monthlyAmount: number;

  @IsInt()
  @Min(0)
  @Max(MAX_YEARLY_DISCOUNT_BPS)
  yearlyDiscountBps: number;
}
