import { MigrationInterface, QueryRunner } from 'typeorm';

const PROVIDER_TABLES = [
  'billing_plan_prices',
  'billing_webhook_events',
  'payment_orders',
  'payment_transactions',
  'workspace_subscriptions',
];

const BLOCKERS = [
  {
    reason: 'SePay payment transactions exist',
    sql: `SELECT 1 FROM "payment_transactions" WHERE "provider"::text = 'SEPAY'`,
  },
  {
    reason: 'SePay webhook events exist',
    sql: `SELECT 1 FROM "billing_webhook_events" WHERE "provider"::text = 'SEPAY'`,
  },
  {
    reason: 'SePay subscriptions exist',
    sql: `SELECT 1 FROM "workspace_subscriptions" WHERE "provider"::text = 'SEPAY'`,
  },
  {
    reason: 'SePay template purchases exist',
    sql: `SELECT 1 FROM "template_purchases" WHERE "provider" = 'SEPAY'`,
  },
  {
    reason: 'SePay orders may have been paid',
    sql: `SELECT 1 FROM "payment_orders" WHERE "provider"::text = 'SEPAY' AND ("paid_at" IS NOT NULL OR "status"::text NOT IN ('PENDING', 'EXPIRED'))`,
  },
  {
    reason: 'Transactions belong to SePay orders',
    sql: `SELECT 1 FROM "payment_transactions" t JOIN "payment_orders" o ON o."id" = t."payment_order_id" WHERE o."provider"::text = 'SEPAY'`,
  },
  {
    reason: 'SePay orders are still open',
    sql: `SELECT 1 FROM "payment_orders" WHERE "provider"::text = 'SEPAY' AND "status"::text = 'PENDING' AND ("expires_at" IS NULL OR "expires_at" > clock_timestamp())`,
  },
  {
    reason: 'Webhook events refer to SePay orders',
    sql: `SELECT 1 FROM "billing_webhook_events" e JOIN "payment_orders" o ON strpos(e."payload"::text, o."id"::text) > 0 OR strpos(e."payload"::text, o."order_code") > 0 WHERE o."provider"::text = 'SEPAY'`,
  },
  {
    reason: 'Admin history refers to SePay orders or prices',
    sql: `SELECT 1 FROM "admin_actions" a JOIN (SELECT "id" FROM "payment_orders" WHERE "provider"::text = 'SEPAY' UNION ALL SELECT "id" FROM "billing_plan_prices" WHERE "provider"::text = 'SEPAY') r ON a."target_id" = r."id" OR strpos(a."changes"::text, r."id"::text) > 0`,
  },
  {
    reason: 'Subscriptions use SePay prices',
    sql: `SELECT 1 FROM "workspace_subscriptions" s JOIN "billing_plan_prices" p ON p."id" = s."plan_price_id" WHERE p."provider"::text = 'SEPAY'`,
  },
  {
    reason: 'Orders and prices use different providers',
    sql: `SELECT 1 FROM "payment_orders" o JOIN "billing_plan_prices" p ON p."id" = o."plan_price_id" WHERE (o."provider"::text = 'SEPAY') <> (p."provider"::text = 'SEPAY')`,
  },
  {
    reason: 'Active SePay prices have no matching active Stripe price',
    sql: `SELECT 1 FROM "billing_plan_prices" p WHERE p."provider"::text = 'SEPAY' AND p."is_active" AND NOT EXISTS (SELECT 1 FROM "billing_plan_prices" s WHERE s."provider"::text = 'STRIPE' AND s."is_active" AND s."plan_id" = p."plan_id" AND s."billing_interval" = p."billing_interval" AND s."currency" = p."currency")`,
  },
];

export class DropSepay1795620000000 implements MigrationInterface {
  name = 'DropSepay1795620000000';

  async up(runner: QueryRunner): Promise<void> {
    const tables = [...PROVIDER_TABLES, 'template_purchases'];
    await runner.query(
      `LOCK TABLE ${tables.map((table) => `"${table}"`).join(', ')} IN ACCESS EXCLUSIVE MODE`,
    );

    for (const { reason, sql } of BLOCKERS) {
      const rows = (await runner.query(`${sql} LIMIT 1`)) as unknown[];
      if (rows.length) {
        throw new Error(`Cannot remove SePay: ${reason}`);
      }
    }

    await runner.query(
      `DELETE FROM "payment_orders" WHERE "provider"::text = 'SEPAY'`,
    );
    await runner.query(
      `DELETE FROM "billing_plan_prices" WHERE "provider"::text = 'SEPAY'`,
    );

    for (const table of PROVIDER_TABLES) {
      const enumName = `${table}_provider_enum`;
      await runner.query(
        `ALTER TYPE "public"."${enumName}" RENAME TO "${enumName}_old"`,
      );
      await runner.query(
        `CREATE TYPE "public"."${enumName}" AS ENUM('STRIPE')`,
      );
      await runner.query(
        `ALTER TABLE "${table}" ALTER COLUMN "provider" TYPE "public"."${enumName}" USING "provider"::text::"public"."${enumName}"`,
      );
      await runner.query(`DROP TYPE "public"."${enumName}_old"`);
    }
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const table of PROVIDER_TABLES) {
      await runner.query(
        `ALTER TYPE "public"."${table}_provider_enum" ADD VALUE IF NOT EXISTS 'SEPAY'`,
      );
    }
  }
}
