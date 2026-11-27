import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWorkspaceLimitRequestRevocation1795570000000 implements MigrationInterface {
  name = 'AddWorkspaceLimitRequestRevocation1795570000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD "revoked_by" uuid`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD "revoked_at" TIMESTAMP WITH TIME ZONE`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD "revocation_reason" character varying(1000)`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP CONSTRAINT "CHK_workspace_limit_requests_status"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD CONSTRAINT "CHK_workspace_limit_requests_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED'))`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD CONSTRAINT "CHK_workspace_limit_requests_revoked" CHECK ("status" <> 'REVOKED' OR ("revoked_at" IS NOT NULL AND "revocation_reason" IS NOT NULL))`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD CONSTRAINT "FK_workspace_limit_requests_revoked_by" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "workspace_limit_requests" SET "status" = 'REJECTED', "rejection_reason" = "revocation_reason" WHERE "status" = 'REVOKED'`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP CONSTRAINT "FK_workspace_limit_requests_revoked_by"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP CONSTRAINT "CHK_workspace_limit_requests_revoked"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP CONSTRAINT "CHK_workspace_limit_requests_status"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD CONSTRAINT "CHK_workspace_limit_requests_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED'))`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP COLUMN "revocation_reason"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP COLUMN "revoked_at"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP COLUMN "revoked_by"`,
    );
  }
}
