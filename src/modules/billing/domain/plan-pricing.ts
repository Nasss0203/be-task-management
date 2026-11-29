export const PLAN_PRICING_CURRENCY = 'VND';
export const PRICE_STEP = 1_000;
export const MIN_MONTHLY_AMOUNT = 1_000;
export const MAX_MONTHLY_AMOUNT = 1_000_000_000;
export const MAX_YEARLY_DISCOUNT_BPS = 9_000;

const FULL_PRICE_BPS = 10_000;
const ROUNDING_UNIT = FULL_PRICE_BPS * PRICE_STEP;

export function calculateYearlyAmount(
  monthlyAmount: number,
  yearlyDiscountBps: number,
): number {
  const scaledAmount =
    monthlyAmount * 12 * (FULL_PRICE_BPS - yearlyDiscountBps) +
    ROUNDING_UNIT / 2;

  return (scaledAmount - (scaledAmount % ROUNDING_UNIT)) / FULL_PRICE_BPS;
}
