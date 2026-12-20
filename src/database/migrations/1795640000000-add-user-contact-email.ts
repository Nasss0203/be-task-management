import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserContactEmail1795640000000 implements MigrationInterface {
  name = 'AddUserContactEmail1795640000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "contact_email" character varying(255)`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "users" DROP COLUMN IF EXISTS "contact_email"`,
    );
  }
}
