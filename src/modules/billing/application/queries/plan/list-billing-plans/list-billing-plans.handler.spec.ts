import { BillingInterval } from '../../../../domain/constants/billing-interval.constant';
import { BillingPlanPrice } from '../../../../domain/entities/billing-plan-price.entity';
import { BillingPlan } from '../../../../domain/entities/billing-plan.entity';
import { ListBillingPlansHandler } from './list-billing-plans.handler';

describe('ListBillingPlansHandler', () => {
  it('returns prices that are not tied to a payment provider', async () => {
    const plan = BillingPlan.create({
      id: 'plan-1',
      code: 'PLUS',
      name: 'Plus',
    });
    const price = BillingPlanPrice.create({
      id: 'price-1',
      planId: 'plan-1',
      billingInterval: BillingInterval.MONTHLY,
      currency: 'VND',
      amount: 99000,
    });
    const handler = new ListBillingPlansHandler(
      { findActivePublic: () => Promise.resolve([plan]) } as never,
      { findAll: () => Promise.resolve([]) } as never,
      { findByPlanIds: () => Promise.resolve([]) } as never,
      { findActiveByPlanIds: () => Promise.resolve([price]) } as never,
    );

    const result = await handler.execute({});

    expect(result.items[0].prices).toEqual([
      {
        id: 'price-1',
        billingInterval: 'MONTHLY',
        currency: 'VND',
        amount: 99000,
      },
    ]);
  });
});
