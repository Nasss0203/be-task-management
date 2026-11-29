import { DataSource, QueryRunner } from 'typeorm';

import { UpdateAdminBillingPlanPricingCommand } from '../modules/admin/application/commands/update-admin-billing-plan-pricing/update-admin-billing-plan-pricing.command';
import { UpdateAdminBillingPlanPricingHandler } from '../modules/admin/application/commands/update-admin-billing-plan-pricing/update-admin-billing-plan-pricing.handler';
import { TypeOrmAdminBillingPlanReader } from '../modules/admin/infrastructure/persistence/typeorm/readers/typeorm-admin-billing-plan.reader';
import { TypeOrmAdminBillingPlanWriter } from '../modules/admin/infrastructure/persistence/typeorm/writers/typeorm-admin-billing-plan.writer';
import { DropSepay1795620000000 } from './migrations/1795620000000-drop-sepay';
import { SharePlanPrices1795630000000 } from './migrations/1795630000000-share-plan-prices';

const url = process.env.SHARE_PLAN_PRICES_TEST_DATABASE_URL;
const describePostgres =
  process.env.RUN_SHARE_PLAN_PRICES_PG_E2E === '1' ? describe : describe.skip;

const FREE = '10000000-0000-4000-8000-000000000000';
const PLUS = '10000000-0000-4000-8000-000000000001';
const BUSINESS = '10000000-0000-4000-8000-000000000002';
const PLUS_MONTH = '20000000-0000-4000-8000-000000000001';
const PLUS_YEAR = '20000000-0000-4000-8000-000000000002';
const PLUS_OLD = '20000000-0000-4000-8000-000000000003';
const PLUS_USD = '20000000-0000-4000-8000-000000000004';
const EXTRA = '20000000-0000-4000-8000-000000000009';
const ADMIN = '30000000-0000-4000-8000-000000000001';

interface PriceRow {
  id: string;
  billing_interval: string;
  currency: string;
  amount: string;
}

describePostgres('shared plan prices', () => {
  const migration = new SharePlanPrices1795630000000();
  let db: DataSource;

  beforeAll(async () => {
    if (!url) {
      throw new Error('SHARE_PLAN_PRICES_TEST_DATABASE_URL is required');
    }
    const { hostname, pathname } = new URL(url);
    if (
      !['localhost', '127.0.0.1'].includes(hostname) ||
      !pathname.endsWith('_test')
    ) {
      throw new Error('Refusing to run against a non-local test database');
    }
    db = new DataSource({ type: 'postgres', url, entities: [] });
    await db.initialize();
    const [{ count }] = await db.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'`,
    );
    if (count) {
      await db.destroy();
      throw new Error('Refusing to run against a non-empty database');
    }
  });

  beforeEach(async () => {
    await db.query(`
      CREATE EXTENSION "uuid-ossp";
      CREATE TYPE billing_plan_prices_provider_enum AS ENUM ('STRIPE');
      CREATE TYPE billing_interval AS ENUM ('MONTHLY', 'YEARLY');
      CREATE TABLE billing_plans (
        id uuid PRIMARY KEY, code varchar(100) NOT NULL UNIQUE,
        name varchar(150) NOT NULL, description text,
        is_active boolean NOT NULL DEFAULT true, is_public boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE billing_plan_prices (
        id uuid PRIMARY KEY, plan_id uuid NOT NULL, billing_interval billing_interval NOT NULL,
        currency varchar(3) NOT NULL, amount bigint NOT NULL,
        provider billing_plan_prices_provider_enum NOT NULL,
        provider_price_id varchar(255), is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX "IDX_billing_plan_prices_provider" ON billing_plan_prices (provider);
      CREATE TABLE billing_features (
        id uuid PRIMARY KEY, code varchar NOT NULL UNIQUE, name varchar NOT NULL,
        description text, value_type varchar NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE billing_plan_features (
        id uuid PRIMARY KEY, plan_id uuid NOT NULL, feature_id uuid NOT NULL, value jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (plan_id, feature_id)
      );
      CREATE TABLE admin_actions (
        actor_user_id uuid, action varchar, target_type varchar, target_id uuid,
        changes jsonb, ip_address varchar, user_agent varchar
      );
      CREATE TABLE payment_orders (id int PRIMARY KEY, plan_price_id uuid, amount bigint);
      INSERT INTO payment_orders VALUES (1, '${PLUS_MONTH}', 99000);
      INSERT INTO billing_plans (id, code, name) VALUES
        ('${FREE}', 'FREE', 'Free'), ('${PLUS}', 'PLUS', 'Plus'), ('${BUSINESS}', 'BUSINESS', 'Business');
      INSERT INTO billing_plan_prices
        (id, plan_id, billing_interval, currency, amount, provider, is_active) VALUES
        ('${PLUS_MONTH}', '${PLUS}', 'MONTHLY', 'VND', 99000, 'STRIPE', true),
        ('${PLUS_YEAR}', '${PLUS}', 'YEARLY', 'VND', 990000, 'STRIPE', true),
        ('${PLUS_OLD}', '${PLUS}', 'MONTHLY', 'VND', 79500, 'STRIPE', false),
        ('${PLUS_USD}', '${PLUS}', 'MONTHLY', 'USD', 499, 'STRIPE', true),
        (gen_random_uuid(), '${BUSINESS}', 'MONTHLY', 'VND', 249000, 'STRIPE', true),
        (gen_random_uuid(), '${BUSINESS}', 'YEARLY', 'VND', 2490000, 'STRIPE', true);
    `);
  });

  afterEach(async () => {
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });

  async function inTransaction(work: (runner: QueryRunner) => Promise<void>) {
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    try {
      await work(runner);
      await runner.commitTransaction();
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  const up = () => inTransaction((runner) => migration.up(runner));
  const down = () => inTransaction((runner) => migration.down(runner));

  function snapshot(): Promise<unknown> {
    return db.query(`
      SELECT to_jsonb(t) - 'provider' - 'provider_price_id' AS row FROM billing_plan_prices t
      UNION ALL SELECT to_jsonb(o) FROM payment_orders o
      UNION ALL SELECT to_jsonb(p) - 'yearly_discount_bps' FROM billing_plans p
      ORDER BY 1
    `);
  }

  function schema(): Promise<unknown> {
    return db.query(`
      SELECT concat_ws(' ', table_name, column_name, data_type, is_nullable, column_default) AS item
      FROM information_schema.columns WHERE table_schema = 'public'
      UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
      UNION ALL SELECT conname || pg_get_constraintdef(oid) FROM pg_constraint
        WHERE connamespace = 'public'::regnamespace
      UNION ALL SELECT t.typname || ' ' || e.enumlabel FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
      ORDER BY 1
    `);
  }

  function discounts(): Promise<unknown> {
    return db.query(
      `SELECT code, yearly_discount_bps AS bps FROM billing_plans ORDER BY code`,
    );
  }

  function activePrices(planId = PLUS): Promise<PriceRow[]> {
    return db.query<PriceRow[]>(
      `SELECT id, billing_interval, currency, amount FROM billing_plan_prices
       WHERE plan_id = $1 AND is_active ORDER BY currency DESC, billing_interval`,
      [planId],
    );
  }

  describe('migration', () => {
    it('keeps every price and order and fills in the discounts', async () => {
      const before = await snapshot();
      const schemaBefore = await schema();

      await up();

      expect(await snapshot()).toEqual(before);
      expect(await discounts()).toEqual([
        { code: 'BUSINESS', bps: 1667 },
        { code: 'FREE', bps: 0 },
        { code: 'PLUS', bps: 1667 },
      ]);
      expect(await schema()).not.toEqual(schemaBefore);

      await down();

      expect(await snapshot()).toEqual(before);
      expect(await schema()).toEqual(schemaBefore);
      expect(
        await db.query(
          `SELECT DISTINCT provider::text, provider_price_id FROM billing_plan_prices`,
        ),
      ).toEqual([{ provider: 'STRIPE', provider_price_id: null }]);

      await up();

      expect(await snapshot()).toEqual(before);
    });

    it('leaves a type that the SePay migration can roll back', async () => {
      await up();
      await down();
      await db.query(`
        CREATE TYPE billing_webhook_events_provider_enum AS ENUM ('STRIPE');
        CREATE TYPE payment_orders_provider_enum AS ENUM ('STRIPE');
        CREATE TYPE payment_transactions_provider_enum AS ENUM ('STRIPE');
        CREATE TYPE workspace_subscriptions_provider_enum AS ENUM ('STRIPE');
      `);

      await inTransaction((runner) =>
        new DropSepay1795620000000().down(runner),
      );

      expect(
        await db.query(
          `SELECT enum_range(NULL::billing_plan_prices_provider_enum)::text AS labels`,
        ),
      ).toEqual([{ labels: '{STRIPE,SEPAY}' }]);
    });

    it('leaves plans without both prices at zero discount', async () => {
      await db.query(`DELETE FROM billing_plan_prices WHERE id = $1`, [
        PLUS_YEAR,
      ]);

      await up();

      expect(await discounts()).toContainEqual({ code: 'PLUS', bps: 0 });
    });

    it.each([
      [
        'prices from another provider exist',
        `ALTER TYPE billing_plan_prices_provider_enum ADD VALUE 'OTHER'`,
        `UPDATE billing_plan_prices SET provider = 'OTHER' WHERE id = '${PLUS_OLD}'`,
      ],
      [
        'prices have a provider price id',
        `UPDATE billing_plan_prices SET provider_price_id = 'price_1' WHERE id = '${PLUS_OLD}'`,
      ],
      [
        'a plan has duplicate active prices',
        `UPDATE billing_plan_prices SET is_active = true, amount = 99000 WHERE id = '${PLUS_OLD}'`,
      ],
      [
        'a monthly price is invalid',
        `UPDATE billing_plan_prices SET amount = 99500 WHERE id = '${PLUS_MONTH}'`,
      ],
      [
        'a monthly price is invalid',
        `UPDATE billing_plan_prices SET amount = 0 WHERE id IN ('${PLUS_MONTH}', '${PLUS_YEAR}')`,
      ],
      [
        'a yearly discount is not between 0% and 90%',
        `UPDATE billing_plan_prices SET amount = 1189000 WHERE id = '${PLUS_YEAR}'`,
      ],
      [
        'a yearly discount is not between 0% and 90%',
        `UPDATE billing_plan_prices SET amount = 100000 WHERE id = '${PLUS_YEAR}'`,
      ],
      [
        'a yearly price does not match its monthly price and discount',
        `UPDATE billing_plan_prices SET amount = 990400 WHERE id = '${PLUS_YEAR}'`,
      ],
    ])('changes nothing when %s', async (reason, ...statements) => {
      for (const statement of statements) await db.query(statement);
      const before = [await snapshot(), await schema()];

      await expect(up()).rejects.toThrow(`Cannot share plan prices: ${reason}`);

      expect([await snapshot(), await schema()]).toEqual(before);
    });
  });

  describe('after the migration', () => {
    let handler: UpdateAdminBillingPlanPricingHandler;
    let reader: TypeOrmAdminBillingPlanReader;

    beforeEach(async () => {
      await up();
      reader = new TypeOrmAdminBillingPlanReader(db);
      handler = new UpdateAdminBillingPlanPricingHandler(
        reader,
        new TypeOrmAdminBillingPlanWriter(db),
      );
    });

    function save(monthlyAmount: number, yearlyDiscountBps: number) {
      return handler.execute(
        new UpdateAdminBillingPlanPricingCommand(
          PLUS,
          PLUS_MONTH,
          PLUS_YEAR,
          monthlyAmount,
          yearlyDiscountBps,
          { userId: ADMIN },
        ),
      );
    }

    async function actions(): Promise<number> {
      const [{ count }] = await db.query<{ count: number }[]>(
        `SELECT count(*)::int AS count FROM admin_actions`,
      );
      return count;
    }

    it('rejects a second active price but allows inactive and USD prices', async () => {
      const insert = (interval: string, currency: string, isActive: boolean) =>
        db.query(
          `INSERT INTO billing_plan_prices (id, plan_id, billing_interval, currency, amount, is_active)
           VALUES (gen_random_uuid(), $1, $2, $3, 1000, $4)`,
          [PLUS, interval, currency, isActive],
        );

      await expect(insert('MONTHLY', 'VND', true)).rejects.toThrow(
        'UQ_billing_plan_prices_active',
      );
      await insert('MONTHLY', 'VND', false);
      await insert('YEARLY', 'USD', true);
    });

    it.each([-1, 9001])('rejects a discount of %i bps', async (bps) => {
      await expect(
        db.query(`UPDATE billing_plans SET yearly_discount_bps = $1`, [bps]),
      ).rejects.toThrow('CHK_billing_plans_yearly_discount_bps');
    });

    it('saves the monthly price, discount, yearly price and history together', async () => {
      const plan = await save(120000, 2000);

      expect(plan.yearlyDiscountBps).toBe(2000);
      expect(plan.prices[0]).not.toHaveProperty('provider');
      expect(plan.prices[0]).not.toHaveProperty('providerPriceId');
      const prices = await activePrices();
      expect(prices).toMatchObject([
        { billing_interval: 'MONTHLY', currency: 'VND', amount: '120000' },
        { billing_interval: 'YEARLY', currency: 'VND', amount: '1152000' },
        { id: PLUS_USD, amount: '499' },
      ]);
      expect(
        await db.query(
          `SELECT amount, is_active FROM billing_plan_prices WHERE id IN ($1, $2) ORDER BY amount`,
          [PLUS_MONTH, PLUS_YEAR],
        ),
      ).toEqual([
        { amount: '99000', is_active: false },
        { amount: '990000', is_active: false },
      ]);
      expect(await db.query(`SELECT * FROM payment_orders`)).toEqual([
        { id: 1, plan_price_id: PLUS_MONTH, amount: '99000' },
      ]);
      expect(
        await db.query(`SELECT actor_user_id, changes FROM admin_actions`),
      ).toEqual([
        {
          actor_user_id: ADMIN,
          changes: {
            currency: 'VND',
            monthlyAmount: { from: 99000, to: 120000 },
            yearlyDiscountBps: { from: 1667, to: 2000 },
            yearlyAmount: { from: 990000, to: 1152000 },
            monthlyPriceId: { from: PLUS_MONTH, to: prices[0].id },
            yearlyPriceId: { from: PLUS_YEAR, to: prices[1].id },
          },
        },
      ]);
    });

    it('lists plans with their discount and filters by billing period', async () => {
      const all = await reader.listPlans({ page: 1, limit: 2 });
      expect(all.total).toBe(3);
      expect(
        all.items.map(({ code, yearlyDiscountBps }) => [
          code,
          yearlyDiscountBps,
        ]),
      ).toEqual([
        ['FREE', 0],
        ['PLUS', 1667],
      ]);

      const yearly = await reader.listPlans({
        page: 1,
        limit: 10,
        search: PLUS_YEAR,
        isActive: true,
        isPublic: true,
        billingInterval: 'YEARLY' as never,
      });
      expect(yearly.total).toBe(1);
      expect(yearly.items[0].prices.map(({ id }) => id)).toEqual([PLUS_YEAR]);
    });

    it.each([
      ['the yearly price', 'billing_plan_prices', `NEW.amount = 1152000`],
      ['the history', 'admin_actions', 'true'],
    ])('undoes everything when saving %s fails', async (_name, table, when) => {
      await db.query(`
        CREATE FUNCTION fail_insert() RETURNS trigger LANGUAGE plpgsql
          AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$;
        CREATE TRIGGER fail_insert BEFORE INSERT ON ${table}
          FOR EACH ROW WHEN (${when}) EXECUTE FUNCTION fail_insert();
      `);
      const before = [await snapshot(), await discounts()];

      await expect(save(120000, 2000)).rejects.toThrow('test failure');

      expect([await snapshot(), await discounts()]).toEqual(before);
      expect(await actions()).toBe(0);
    });

    it('lets only one of two admins save at the same time', async () => {
      const results = await Promise.allSettled([
        save(120000, 2000),
        save(130000, 1000),
      ]);

      expect(results.map(({ status }) => status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      const failed = results.find(
        (result): result is PromiseRejectedResult =>
          result.status === 'rejected',
      );
      expect(failed?.reason).toMatchObject({ status: 409 });
      expect(
        (await activePrices()).filter(({ currency }) => currency === 'VND'),
      ).toHaveLength(2);
      expect(await actions()).toBe(1);
    });

    describe('seed', () => {
      async function seed() {
        let finish!: () => void;
        const finished = new Promise<void>((resolve) => (finish = resolve));
        jest.isolateModules(() => {
          jest.doMock('../app.module', () => ({ AppModule: class {} }));
          jest.doMock('@nestjs/core', () => ({
            NestFactory: {
              createApplicationContext: () =>
                Promise.resolve({
                  get: () => db,
                  close: () => {
                    finish();
                    return Promise.resolve();
                  },
                }),
            },
          }));
          jest.requireActual('./seeds/billing-catalog.seed');
        });
        await finished;
        jest.dontMock('../app.module');
        jest.dontMock('@nestjs/core');
        await new Promise((resolve) => setImmediate(resolve));
        const failed = process.exitCode;
        process.exitCode = undefined;
        expect(failed).toBeUndefined();
      }

      async function seedTwice() {
        await seed();
        await seed();
      }

      it('keeps prices and discounts changed by an admin', async () => {
        await save(120000, 2000);
        const before = [await activePrices(), await discounts()];

        await seedTwice();

        expect([await activePrices(), await discounts()]).toEqual(before);
      });

      it('does not complete or reactivate existing prices', async () => {
        await db.query(`DELETE FROM billing_plan_prices WHERE id = $1`, [
          PLUS_YEAR,
        ]);
        await db.query(
          `UPDATE billing_plan_prices SET is_active = false WHERE plan_id = $1`,
          [BUSINESS],
        );
        const count = () =>
          db.query(`SELECT plan_id, count(*)::int, count(*) FILTER (WHERE is_active)::int AS active
            FROM billing_plan_prices GROUP BY plan_id ORDER BY plan_id`);
        const before = [await count(), await discounts()];

        await seedTwice();

        expect([await count(), await discounts()]).toEqual(before);
      });

      it('adds one pair of prices to a paid plan without any', async () => {
        await db.query(`DELETE FROM billing_plan_prices`);
        await db.query(`UPDATE billing_plans SET yearly_discount_bps = 0`);

        await seedTwice();

        expect(await activePrices()).toMatchObject([
          { billing_interval: 'MONTHLY', amount: '99000' },
          { billing_interval: 'YEARLY', amount: '990000' },
        ]);
        expect(await activePrices(BUSINESS)).toMatchObject([
          { billing_interval: 'MONTHLY', amount: '249000' },
          { billing_interval: 'YEARLY', amount: '2490000' },
        ]);
        expect(await activePrices(FREE)).toEqual([]);
        expect(await discounts()).toEqual([
          { code: 'BUSINESS', bps: 1667 },
          { code: 'FREE', bps: 0 },
          { code: 'PLUS', bps: 1667 },
        ]);
      });

      it('waits for an admin who is saving prices', async () => {
        const runner = db.createQueryRunner();
        await runner.startTransaction();
        await runner.query(
          `SELECT 1 FROM billing_plans WHERE id = $1 FOR UPDATE`,
          [PLUS],
        );
        const seeded = seed();
        for (let waiting = 0; waiting === 0; ) {
          [{ waiting }] = await db.query<{ waiting: number }[]>(
            `SELECT count(*)::int AS waiting FROM pg_locks WHERE NOT granted`,
          );
        }

        await runner.query(
          `INSERT INTO billing_plan_prices (id, plan_id, billing_interval, currency, amount, is_active)
           VALUES ('${EXTRA}', '${PLUS}', 'MONTHLY', 'VND', 1000, false)`,
        );
        await runner.commitTransaction();
        await runner.release();

        await seeded;
      });
    });
  });
});
