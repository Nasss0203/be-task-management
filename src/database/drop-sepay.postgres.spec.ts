import { DataSource, QueryRunner } from 'typeorm';

import { DropSepay1795620000000 } from './migrations/1795620000000-drop-sepay';

const url = process.env.DROP_SEPAY_TEST_DATABASE_URL;
const describePostgres =
  process.env.RUN_DROP_SEPAY_PG_E2E === '1' ? describe : describe.skip;

const TABLES = [
  'billing_plan_prices',
  'billing_webhook_events',
  'payment_orders',
  'payment_transactions',
  'workspace_subscriptions',
];
const PLAN = '10000000-0000-4000-8000-000000000001';
const SEPAY_PRICE = '20000000-0000-4000-8000-000000000001';
const STRIPE_PRICE = '20000000-0000-4000-8000-000000000002';
const SEPAY_ORDER = '30000000-0000-4000-8000-000000000001';
const STRIPE_ORDER = '30000000-0000-4000-8000-000000000002';

type TableRow = { row: { provider?: string | null } };

describePostgres('DropSepay migration', () => {
  const migration = new DropSepay1795620000000();
  let db: DataSource;
  let runner: QueryRunner;

  beforeAll(async () => {
    if (!url) throw new Error('DROP_SEPAY_TEST_DATABASE_URL is required');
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
    if (count) throw new Error('Refusing to run against a non-empty database');
  });

  beforeEach(async () => {
    runner = db.createQueryRunner();
    await runner.startTransaction();
    for (const table of TABLES) {
      await runner.query(
        `CREATE TYPE public.${table}_provider_enum AS ENUM('STRIPE', 'SEPAY')`,
      );
    }
    await runner.query(`
      CREATE TABLE billing_plan_prices (
        id uuid PRIMARY KEY, plan_id uuid NOT NULL, billing_interval text NOT NULL,
        currency text NOT NULL, is_active boolean NOT NULL,
        provider billing_plan_prices_provider_enum NOT NULL
      );
      CREATE INDEX price_provider ON billing_plan_prices (provider);
      CREATE TABLE payment_orders (
        id uuid PRIMARY KEY, plan_price_id uuid NOT NULL, order_code text NOT NULL,
        status text NOT NULL, expires_at timestamptz, paid_at timestamptz,
        provider payment_orders_provider_enum NOT NULL
      );
      CREATE TABLE payment_transactions (
        payment_order_id uuid NOT NULL, provider_transaction_id text,
        provider payment_transactions_provider_enum NOT NULL,
        UNIQUE (provider, provider_transaction_id)
      );
      CREATE TABLE billing_webhook_events (
        payload jsonb NOT NULL, provider billing_webhook_events_provider_enum NOT NULL
      );
      CREATE TABLE workspace_subscriptions (
        plan_price_id uuid, provider workspace_subscriptions_provider_enum
      );
      CREATE TABLE template_purchases (provider varchar);
      CREATE TABLE admin_actions (target_id uuid, changes jsonb NOT NULL);
      INSERT INTO billing_plan_prices VALUES
        ('${SEPAY_PRICE}', '${PLAN}', 'MONTHLY', 'VND', true, 'SEPAY'),
        ('${STRIPE_PRICE}', '${PLAN}', 'MONTHLY', 'VND', true, 'STRIPE');
      INSERT INTO payment_orders VALUES
        ('${SEPAY_ORDER}', '${SEPAY_PRICE}', 'TM1', 'PENDING', now() - interval '1 day', NULL, 'SEPAY'),
        ('${STRIPE_ORDER}', '${STRIPE_PRICE}', 'TM2', 'PAID', now(), now(), 'STRIPE');
      INSERT INTO payment_transactions VALUES ('${STRIPE_ORDER}', 'pi_1', 'STRIPE');
      INSERT INTO billing_webhook_events VALUES ('{"code":"TM2"}', 'STRIPE');
      INSERT INTO workspace_subscriptions VALUES ('${STRIPE_PRICE}', 'STRIPE'), (NULL, NULL);
      INSERT INTO template_purchases VALUES ('STRIPE'), (NULL);
    `);
  });

  afterEach(async () => {
    await runner.rollbackTransaction();
    await runner.release();
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });

  async function rows(): Promise<Record<string, TableRow[]>> {
    const result: Record<string, TableRow[]> = {};
    for (const table of [...TABLES, 'template_purchases', 'admin_actions']) {
      result[table] = (await runner.query(
        `SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY 1`,
      )) as TableRow[];
    }
    return result;
  }

  async function enumValues(): Promise<string[]> {
    const result: string[] = [];
    for (const table of TABLES) {
      const [{ labels }] = (await runner.query(
        `SELECT string_agg(enumlabel, ',' ORDER BY enumsortorder) AS labels
         FROM pg_enum WHERE enumtypid = 'public.${table}_provider_enum'::regtype`,
      )) as { labels: string }[];
      result.push(labels);
    }
    return result;
  }

  function indexes(): Promise<unknown> {
    return runner.query(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1`,
    );
  }

  const onlyStripe = TABLES.map(() => 'STRIPE');
  const bothProviders = TABLES.map(() => 'STRIPE,SEPAY');

  it('removes only unpaid SePay data and can run again after down', async () => {
    const before = await rows();
    const indexesBefore = await indexes();

    await migration.up(runner);

    const after = await rows();
    for (const [table, list] of Object.entries(before)) {
      expect(after[table]).toEqual(
        list.filter(({ row }) => row.provider !== 'SEPAY'),
      );
    }
    expect(after.payment_orders).toHaveLength(1);
    expect(after.billing_plan_prices).toHaveLength(1);
    expect(await enumValues()).toEqual(onlyStripe);
    expect(await indexes()).toEqual(indexesBefore);

    await migration.down(runner);
    expect(await enumValues()).toEqual(bothProviders);
    await migration.up(runner);
    expect(await rows()).toEqual(after);
    expect(await enumValues()).toEqual(onlyStripe);
  });

  it('removes expired orders and inactive prices without a Stripe price', async () => {
    await runner.query(`
      UPDATE payment_orders SET status = 'EXPIRED' WHERE provider = 'SEPAY';
      UPDATE billing_plan_prices SET is_active = false WHERE provider = 'SEPAY';
      UPDATE billing_plan_prices SET currency = 'USD' WHERE provider = 'STRIPE';
    `);

    await migration.up(runner);

    expect((await rows()).payment_orders).toHaveLength(1);
    expect(await enumValues()).toEqual(onlyStripe);
  });

  it.each([
    [
      'SePay payment transactions exist',
      `INSERT INTO payment_transactions VALUES ('${STRIPE_ORDER}', 'x', 'SEPAY')`,
    ],
    [
      'SePay webhook events exist',
      `INSERT INTO billing_webhook_events VALUES ('{}', 'SEPAY')`,
    ],
    [
      'SePay subscriptions exist',
      `INSERT INTO workspace_subscriptions VALUES (NULL, 'SEPAY')`,
    ],
    [
      'SePay template purchases exist',
      `INSERT INTO template_purchases VALUES ('SEPAY')`,
    ],
    ...['PAID', 'FAILED', 'CANCELED'].map((status) => [
      'SePay orders may have been paid',
      `UPDATE payment_orders SET status = '${status}' WHERE provider = 'SEPAY'`,
    ]),
    [
      'SePay orders may have been paid',
      `UPDATE payment_orders SET paid_at = now() WHERE provider = 'SEPAY'`,
    ],
    [
      'Transactions belong to SePay orders',
      `INSERT INTO payment_transactions VALUES ('${SEPAY_ORDER}', 'x', 'STRIPE')`,
    ],
    [
      'SePay orders are still open',
      `UPDATE payment_orders SET expires_at = now() + interval '1 hour' WHERE provider = 'SEPAY'`,
    ],
    [
      'SePay orders are still open',
      `UPDATE payment_orders SET expires_at = NULL WHERE provider = 'SEPAY'`,
    ],
    ...[SEPAY_ORDER, 'TM1'].map((value) => [
      'Webhook events refer to SePay orders',
      `INSERT INTO billing_webhook_events VALUES ('{"value":"${value}"}', 'STRIPE')`,
    ]),
    ...[SEPAY_ORDER, SEPAY_PRICE].map((id) => [
      'Admin history refers to SePay orders or prices',
      `INSERT INTO admin_actions VALUES ('${id}', '{}')`,
    ]),
    [
      'Admin history refers to SePay orders or prices',
      `INSERT INTO admin_actions VALUES (NULL, '{"priceId":"${SEPAY_PRICE}"}')`,
    ],
    [
      'Subscriptions use SePay prices',
      `INSERT INTO workspace_subscriptions VALUES ('${SEPAY_PRICE}', 'STRIPE')`,
    ],
    [
      'Orders and prices use different providers',
      `UPDATE payment_orders SET plan_price_id = '${SEPAY_PRICE}' WHERE provider = 'STRIPE'`,
    ],
    [
      'Orders and prices use different providers',
      `UPDATE payment_orders SET plan_price_id = '${STRIPE_PRICE}' WHERE provider = 'SEPAY'`,
    ],
    ...[
      `is_active = false`,
      `billing_interval = 'YEARLY'`,
      `currency = 'USD'`,
      `plan_id = '${SEPAY_PRICE}'`,
    ].map((change) => [
      'Active SePay prices have no matching active Stripe price',
      `UPDATE billing_plan_prices SET ${change} WHERE provider = 'STRIPE'`,
    ]),
  ])('stops without changes: %s (%s)', async (reason, sql) => {
    await runner.query(sql);
    const before = await rows();

    await expect(migration.up(runner)).rejects.toThrow(
      `Cannot remove SePay: ${reason}`,
    );

    expect(await rows()).toEqual(before);
    expect(await enumValues()).toEqual(bothProviders);
  });
});
