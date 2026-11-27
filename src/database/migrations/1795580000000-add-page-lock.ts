import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPageLock1795580000000 implements MigrationInterface {
  name = 'AddPageLock1795580000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "pages" ADD "locked_at" TIMESTAMP`);
    await runner.query(`ALTER TABLE "pages" ADD "locked_by" uuid`);
    await runner.query(
      `ALTER TABLE "pages" ADD CONSTRAINT "CHK_pages_locked_by_requires_locked_at" CHECK ("locked_by" IS NULL OR "locked_at" IS NOT NULL)`,
    );
    await runner.query(
      `ALTER TABLE "pages" ADD CONSTRAINT "FK_pages_locked_by" FOREIGN KEY ("locked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "pages" DROP CONSTRAINT "FK_pages_locked_by"`,
    );
    await runner.query(
      `ALTER TABLE "pages" DROP CONSTRAINT "CHK_pages_locked_by_requires_locked_at"`,
    );
    await runner.query(`ALTER TABLE "pages" DROP COLUMN "locked_by"`);
    await runner.query(`ALTER TABLE "pages" DROP COLUMN "locked_at"`);
  }
}
