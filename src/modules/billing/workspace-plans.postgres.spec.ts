import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import {
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';
import { BillingEntitlementService } from './application/services/billing-entitlement.service';
import { BillingPlanOrmEntity } from './infrastructure/persistence/typeorm/entities/billing-plan.orm-entity';
import { WorkspaceSubscriptionOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace-subscription.orm-entity';
import { TypeOrmBillingPlanRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-billing-plan.repository';
import { TypeOrmWorkspaceSubscriptionRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace-subscription.repository';

const FREE = randomUUID();
const PLUS = randomUUID();
const BUSINESS = randomUUID();
const DAY_MS = 24 * 60 * 60 * 1000;

describe('Plans of many workspaces on PostgreSQL', () => {
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let service: BillingEntitlementService;
  let userId: string;

  const subscribe = async (planId: string, endsInDays: number) => {
    const workspaceId = await createWorkspace(db, userId, randomUUID());
    await db.getRepository(WorkspaceSubscriptionOrmEntity).save({
      id: randomUUID(),
      workspace_id: workspaceId,
      plan_id: planId,
      status: 'ACTIVE',
      provider: 'STRIPE',
      current_period_start: new Date(Date.now() - 30 * DAY_MS),
      current_period_end: new Date(Date.now() + endsInDays * DAY_MS),
      cancel_at_period_end: false,
    } as never);
    return workspaceId;
  };

  const countQueries = async (run: () => Promise<unknown>) => {
    const query = jest.spyOn(db.driver, 'createQueryRunner');
    await run();
    const count = query.mock.calls.length;
    query.mockRestore();
    return count;
  };

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect();
    userId = await createUser(db, 'owner');
    await db.query(`
      INSERT INTO billing_plans (id, code, name) VALUES
        ('${FREE}', 'FREE', 'Free'), ('${PLUS}', 'PLUS', 'Plus'), ('${BUSINESS}', 'BUSINESS', 'Business')
    `);
    service = new BillingEntitlementService(
      new TypeOrmWorkspaceSubscriptionRepository(
        db.getRepository(WorkspaceSubscriptionOrmEntity),
      ),
      new TypeOrmBillingPlanRepository(db.getRepository(BillingPlanOrmEntity)),
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  }, 90000);

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  it('reads each plan with the same number of queries for 1 and 10 workspaces', async () => {
    const plus = await subscribe(PLUS, 10);
    const business = await subscribe(BUSINESS, 10);
    const lapsed = await subscribe(BUSINESS, -10);
    const free = await createWorkspace(db, userId, randomUUID());
    const others = await Promise.all(
      Array.from({ length: 6 }, () =>
        createWorkspace(db, userId, randomUUID()),
      ),
    );
    const outsider = await subscribe(PLUS, 10);

    const plans = await service.getPlans([
      plus,
      business,
      lapsed,
      free,
      ...others,
    ]);

    expect(plans.size).toBe(10);
    expect(plans.get(plus)).toEqual({ id: PLUS, code: 'PLUS', name: 'Plus' });
    expect(plans.get(business)?.code).toBe('BUSINESS');
    expect(plans.get(lapsed)?.code).toBe('FREE');
    expect(plans.get(free)?.code).toBe('FREE');
    expect(plans.has(outsider)).toBe(false);

    const one = await countQueries(() => service.getPlans([plus]));
    const ten = await countQueries(() =>
      service.getPlans([plus, business, lapsed, free, ...others]),
    );
    expect(one).toBe(3);
    expect(ten).toBe(one);
  });
});
