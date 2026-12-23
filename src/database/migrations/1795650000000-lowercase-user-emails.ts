import { MigrationInterface, QueryRunner } from 'typeorm';

export class LowercaseUserEmails1795650000000 implements MigrationInterface {
  name = 'LowercaseUserEmails1795650000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`LOCK TABLE "users" IN ACCESS EXCLUSIVE MODE`);

    const [{ count }] = (await runner.query(
      `SELECT count(*)::int AS count FROM (SELECT 1 FROM "users" GROUP BY lower("email") HAVING count(*) > 1) duplicates`,
    )) as [{ count: number }];
    if (count) {
      throw new Error(
        `Cannot lowercase user emails: ${count} email(s) are shared by accounts that differ only in letter case`,
      );
    }

    await runner.query(
      `UPDATE "users" SET "email" = lower("email") WHERE "email" <> lower("email")`,
    );
    await runner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "CHK_users_email_lowercase" CHECK ("email" = lower("email"))`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "CHK_users_email_lowercase"`,
    );
  }
}
