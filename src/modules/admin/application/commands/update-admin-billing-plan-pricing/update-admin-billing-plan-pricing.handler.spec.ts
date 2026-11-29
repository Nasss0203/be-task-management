import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { UpdateAdminBillingPlanPricingCommand } from './update-admin-billing-plan-pricing.command';
import { UpdateAdminBillingPlanPricingHandler } from './update-admin-billing-plan-pricing.handler';

describe('UpdateAdminBillingPlanPricingHandler', () => {
  const reader = { getPlanById: jest.fn() };
  const writer = { updatePricing: jest.fn() };
  const handler = new UpdateAdminBillingPlanPricingHandler(
    reader as never,
    writer as never,
  );
  const command = new UpdateAdminBillingPlanPricingCommand(
    'plan-1',
    'month-1',
    'year-1',
    120000,
    2000,
    { userId: 'admin-1' },
  );

  beforeEach(() => jest.resetAllMocks());

  it('saves the pricing and returns the updated plan', async () => {
    writer.updatePricing.mockResolvedValue('UPDATED');
    reader.getPlanById.mockResolvedValue({
      id: 'plan-1',
      yearlyDiscountBps: 2000,
    });

    await expect(handler.execute(command)).resolves.toMatchObject({
      id: 'plan-1',
      yearlyDiscountBps: 2000,
    });
    expect(writer.updatePricing).toHaveBeenCalledWith({
      planId: 'plan-1',
      monthlyPriceId: 'month-1',
      yearlyPriceId: 'year-1',
      monthlyAmount: 120000,
      yearlyDiscountBps: 2000,
      actor: { userId: 'admin-1' },
    });
  });

  it.each([
    ['PLAN_NOT_FOUND', NotFoundException],
    ['CONFLICT', ConflictException],
    ['UNCHANGED', BadRequestException],
  ])('turns %s into an HTTP error', async (result, error) => {
    writer.updatePricing.mockResolvedValue(result);

    await expect(handler.execute(command)).rejects.toBeInstanceOf(error);
    expect(reader.getPlanById).not.toHaveBeenCalled();
  });
});
