import { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueDatabaseRowValues1795660000000 implements MigrationInterface {
  name = 'UniqueDatabaseRowValues1795660000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `LOCK TABLE "database_row_values" IN ACCESS EXCLUSIVE MODE`,
    );

    const [{ count }] = (await runner.query(
      `SELECT count(*)::int AS count FROM (SELECT 1 FROM "database_row_values" GROUP BY "row_id", "property_id" HAVING count(*) > 1) duplicates`,
    )) as [{ count: number }];
    if (count) {
      throw new Error(
        `Cannot make database row values unique: ${count} cell(s) have more than one value`,
      );
    }

    await runner.query(
      `ALTER TABLE "database_row_values" ADD CONSTRAINT "UQ_database_row_values_row_property" UNIQUE ("row_id", "property_id")`,
    );
    await runner.query(
      `CREATE INDEX "IDX_database_row_values_property" ON "database_row_values" ("property_id")`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `DROP INDEX "public"."IDX_database_row_values_property"`,
    );
    await runner.query(
      `ALTER TABLE "database_row_values" DROP CONSTRAINT "UQ_database_row_values_row_property"`,
    );
  }
}
