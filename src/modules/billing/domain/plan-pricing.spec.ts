import { calculateYearlyAmount } from './plan-pricing';

describe('calculateYearlyAmount', () => {
  it.each([
    [99000, 0, 1188000],
    [99000, 1667, 990000],
    [249000, 1667, 2490000],
    [120000, 2000, 1152000],
    [99000, 9000, 119000],
    [1000, 8750, 2000],
    [1000, 8751, 1000],
    [1000, 9000, 1000],
    [1000000000, 0, 12000000000],
    [1000000000, 3333, 8000400000],
  ])(
    'returns the yearly price of %i with %i bps off',
    (monthly, bps, yearly) => {
      expect(calculateYearlyAmount(monthly, bps)).toBe(yearly);
    },
  );
});
