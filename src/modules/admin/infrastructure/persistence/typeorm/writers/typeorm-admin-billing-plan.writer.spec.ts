import { DataSource, EntityManager } from 'typeorm';
import type { UpdateAdminBillingPlanInput } from '../../../../application/ports/admin-billing-plan-writer.port';
import { TypeOrmAdminBillingPlanWriter } from './typeorm-admin-billing-plan.writer';

const PLAN_ID = '4f0f7a49-1a5b-4a3e-9d38-3a3c9f6c1b2e';

function buildInput(
  overrides: Partial<UpdateAdminBillingPlanInput> = {},
): UpdateAdminBillingPlanInput {
  return {
    planId: PLAN_ID,
    name: 'Pro',
    description: null,
    isActive: true,
    isPublic: true,
    features: [
      { featureId: 'feature-1', value: true },
      { featureId: 'feature-2', value: 10 },
    ],
    actor: { userId: 'admin-1', ipAddress: '127.0.0.1', userAgent: 'jest' },
    changes: { name: { from: 'Plus', to: 'Pro' } },
    ...overrides,
  };
}

function expectPlanAudit(query: jest.Mock, call: number) {
  expect(query).toHaveBeenNthCalledWith(
    call,
    expect.stringContaining('INSERT INTO admin_actions'),
    [
      'admin-1',
      'BILLING_PLAN_UPDATED',
      'BILLING_PLAN',
      PLAN_ID,
      JSON.stringify({ name: { from: 'Plus', to: 'Pro' } }),
      '127.0.0.1',
      'jest',
    ],
  );
}

function createWriter(updateResult: unknown) {
  const query = jest
    .fn()
    .mockResolvedValueOnce(updateResult)
    .mockResolvedValue([]);
  const manager = { query } as unknown as EntityManager;
  const transaction = jest.fn(
    (work: (entityManager: EntityManager) => Promise<unknown>) => work(manager),
  );
  const writer = new TypeOrmAdminBillingPlanWriter(
    { transaction } as unknown as DataSource,
    { notify: jest.fn() },
  );

  return { writer, query };
}

describe('TypeOrmAdminBillingPlanWriter.updatePlan', () => {
  it('updates the plan, upserts each feature and records the change for the postgres [rows, affectedCount] result', async () => {
    const { writer, query } = createWriter([[{ id: PLAN_ID }], 1]);

    await expect(writer.updatePlan(buildInput())).resolves.toBe(true);

    expect(query).toHaveBeenCalledTimes(4);
    expect(query).toHaveBeenNthCalledWith(1, expect.any(String), [
      PLAN_ID,
      'Pro',
      null,
      true,
      true,
    ]);
    expect(query).toHaveBeenNthCalledWith(2, expect.any(String), [
      PLAN_ID,
      'feature-1',
      'true',
    ]);
    expect(query).toHaveBeenNthCalledWith(3, expect.any(String), [
      PLAN_ID,
      'feature-2',
      '10',
    ]);
    expectPlanAudit(query, 4);
  });

  it('changes nothing else and records nothing when no plan was updated', async () => {
    const { writer, query } = createWriter([[], 0]);

    await expect(writer.updatePlan(buildInput())).resolves.toBe(false);

    expect(query).toHaveBeenCalledTimes(1);
  });

  it('reads a plain array of rows', async () => {
    const { writer, query } = createWriter([{ id: PLAN_ID }]);

    await expect(writer.updatePlan(buildInput())).resolves.toBe(true);

    expect(query).toHaveBeenCalledTimes(4);
    expectPlanAudit(query, 4);
  });

  it('still records the change when the feature list is empty', async () => {
    const { writer, query } = createWriter([[{ id: PLAN_ID }], 1]);

    await expect(writer.updatePlan(buildInput({ features: [] }))).resolves.toBe(
      true,
    );

    expect(query).toHaveBeenCalledTimes(2);
    expectPlanAudit(query, 2);
  });
});

describe('TypeOrmAdminBillingPlanWriter.updatePricing', () => {
  const input = {
    planId: PLAN_ID,
    monthlyPriceId: 'month-1',
    yearlyPriceId: 'year-1',
    monthlyAmount: 99000,
    yearlyDiscountBps: 1667,
    actor: { userId: 'admin-1' },
  };
  const monthly = {
    id: 'month-1',
    billingInterval: 'MONTHLY',
    amount: '99000',
  };
  const yearly = {
    id: 'year-1',
    billingInterval: 'YEARLY',
    amount: '990000',
  };

  function setUp(prices: unknown[], code = 'PLUS') {
    const { writer, query } = createWriter([{ code, yearlyDiscountBps: 1667 }]);
    query.mockResolvedValueOnce(prices);
    return { writer, query };
  }

  function changesOf(query: jest.Mock) {
    const call = (query.mock.calls as [string, unknown[]][]).find(([sql]) =>
      sql.includes('INSERT INTO admin_actions'),
    );
    return JSON.parse(call![1][4] as string) as unknown;
  }

  it('reports a missing plan', async () => {
    const { writer, query } = createWriter([]);

    await expect(writer.updatePricing(input)).resolves.toBe('PLAN_NOT_FOUND');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the plan is free', [monthly, yearly], 'FREE', {}],
    ['the yearly price is missing', [monthly], 'PLUS', {}],
    ['the monthly price is missing', [yearly], 'PLUS', {}],
    ['there is an extra price', [monthly, yearly, monthly], 'PLUS', {}],
    [
      'the monthly price is stale',
      [monthly, yearly],
      'PLUS',
      { monthlyPriceId: 'old' },
    ],
    [
      'the yearly price is stale',
      [monthly, yearly],
      'PLUS',
      { yearlyPriceId: 'old' },
    ],
  ])('changes nothing when %s', async (_name, prices, code, overrides) => {
    const { writer, query } = setUp(prices, code);

    await expect(
      writer.updatePricing({ ...input, monthlyAmount: 120000, ...overrides }),
    ).resolves.toBe('CONFLICT');
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('changes nothing when the price and discount are the same', async () => {
    const { writer, query } = setUp([monthly, yearly]);

    await expect(writer.updatePricing(input)).resolves.toBe('UNCHANGED');
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('keeps both prices when only the discount changes', async () => {
    const { writer, query } = setUp([monthly, yearly]);

    await expect(
      writer.updatePricing({ ...input, yearlyDiscountBps: 1668 }),
    ).resolves.toBe('UPDATED');

    expect(query).toHaveBeenCalledTimes(4);
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('UPDATE billing_plans'),
      [PLAN_ID, 1668],
    );
    expect(changesOf(query)).toEqual({
      currency: 'VND',
      monthlyAmount: { from: 99000, to: 99000 },
      yearlyDiscountBps: { from: 1667, to: 1668 },
      yearlyAmount: { from: 990000, to: 990000 },
      monthlyPriceId: { from: 'month-1', to: 'month-1' },
      yearlyPriceId: { from: 'year-1', to: 'year-1' },
    });
  });

  it('only replaces the yearly price when only its amount changes', async () => {
    const { writer, query } = setUp([monthly, yearly]);
    query.mockResolvedValueOnce([[], 1]);
    query.mockResolvedValueOnce([{ id: 'year-2' }]);

    await expect(
      writer.updatePricing({ ...input, yearlyDiscountBps: 2000 }),
    ).resolves.toBe('UPDATED');

    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('is_active = FALSE'),
      ['year-1'],
    );
    expect(query).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('INSERT INTO billing_plan_prices'),
      [PLAN_ID, 'YEARLY', 'VND', '950000'],
    );
    expect(changesOf(query)).toMatchObject({
      monthlyPriceId: { from: 'month-1', to: 'month-1' },
      yearlyPriceId: { from: 'year-1', to: 'year-2' },
    });
  });
});
