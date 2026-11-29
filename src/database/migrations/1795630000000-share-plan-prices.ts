import { MigrationInterface, QueryRunner } from 'typeorm';

const ACTIVE_PRICING = `
  SELECT monthly."plan_id", monthly."amount" AS monthly, yearly."amount" AS yearly,
    round((monthly."amount" * 12 - yearly."amount") * 10000.0 / NULLIF(monthly."amount" * 12, 0))::bigint AS bps
  FROM "billing_plan_prices" monthly
  JOIN "billing_plan_prices" yearly
    ON yearly."plan_id" = monthly."plan_id"
    AND yearly."currency" = monthly."currency"
    AND yearly."billing_interval"::text = 'YEARLY'
    AND yearly."is_active"
  WHERE monthly."billing_interval"::text = 'MONTHLY'
    AND monthly."currency" = 'VND'
    AND monthly."is_active"`;

const BLOCKERS = [
  {
    reason: 'prices from another provider exist',
    sql: `SELECT 1 FROM "billing_plan_prices" WHERE "provider"::text <> 'STRIPE'`,
  },
  {
    reason: 'prices have a provider price id',
    sql: `SELECT 1 FROM "billing_plan_prices" WHERE "provider_price_id" IS NOT NULL`,
  },
  {
    reason: 'a plan has duplicate active prices',
    sql: `SELECT 1 FROM "billing_plan_prices" WHERE "is_active" GROUP BY "plan_id", "billing_interval", "currency" HAVING count(*) > 1`,
  },
  {
    reason: 'a monthly price is invalid',
    sql: `SELECT 1 FROM (${ACTIVE_PRICING}) p WHERE p.monthly NOT BETWEEN 1000 AND 1000000000 OR p.monthly % 1000 <> 0`,
  },
  {
    reason: 'a yearly discount is not between 0% and 90%',
    sql: `SELECT 1 FROM (${ACTIVE_PRICING}) p WHERE p.bps NOT BETWEEN 0 AND 9000`,
  },
  {
    reason: 'a yearly price does not match its monthly price and discount',
    sql: `SELECT 1 FROM (${ACTIVE_PRICING}) p WHERE (p.monthly * 12 * (10000 - p.bps) + 5000000) / 10000000 * 1000 <> p.yearly`,
  },
];

export class SharePlanPrices1795630000000 implements MigrationInterface {
  name = 'SharePlanPrices1795630000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `LOCK TABLE "billing_plans", "billing_plan_prices" IN ACCESS EXCLUSIVE MODE`,
    );

    for (const { reason, sql } of BLOCKERS) {
      const rows = (await runner.query(`${sql} LIMIT 1`)) as unknown[];
      if (rows.length) {
        throw new Error(`Cannot share plan prices: ${reason}`);
      }
    }

    await runner.query(
      `ALTER TABLE "billing_plans" ADD "yearly_discount_bps" integer NOT NULL DEFAULT 0`,
    );
    await runner.query(
      `ALTER TABLE "billing_plans" ADD CONSTRAINT "CHK_billing_plans_yearly_discount_bps" CHECK ("yearly_discount_bps" BETWEEN 0 AND 9000)`,
    );
    await runner.query(
      `UPDATE "billing_plans" plan SET "yearly_discount_bps" = p.bps FROM (${ACTIVE_PRICING}) p WHERE p."plan_id" = plan."id"`,
    );

    await runner.query(
      `CREATE UNIQUE INDEX "UQ_billing_plan_prices_active" ON "billing_plan_prices" ("plan_id", "billing_interval", "currency") WHERE "is_active" = true`,
    );
    await runner.query(`DROP INDEX "public"."IDX_billing_plan_prices_provider"`);
    await runner.query(
      `ALTER TABLE "billing_plan_prices" DROP COLUMN "provider", DROP COLUMN "provider_price_id"`,
    );
    await runner.query(
      `DROP TYPE "public"."billing_plan_prices_provider_enum"`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `LOCK TABLE "billing_plans", "billing_plan_prices" IN ACCESS EXCLUSIVE MODE`,
    );
    await runner.query(
      `CREATE TYPE "public"."billing_plan_prices_provider_enum" AS ENUM('STRIPE')`,
    );
    await runner.query(
      `ALTER TABLE "billing_plan_prices" ADD "provider" "public"."billing_plan_prices_provider_enum" NOT NULL DEFAULT 'STRIPE', ADD "provider_price_id" character varying(255)`,
    );
    await runner.query(
      `ALTER TABLE "billing_plan_prices" ALTER COLUMN "provider" DROP DEFAULT`,
    );
    await runner.query(
      `CREATE INDEX "IDX_billing_plan_prices_provider" ON "billing_plan_prices" ("provider")`,
    );
    await runner.query(`DROP INDEX "public"."UQ_billing_plan_prices_active"`);
    await runner.query(
      `ALTER TABLE "billing_plans" DROP CONSTRAINT "CHK_billing_plans_yearly_discount_bps"`,
    );
    await runner.query(
      `ALTER TABLE "billing_plans" DROP COLUMN "yearly_discount_bps"`,
    );
  }
}
