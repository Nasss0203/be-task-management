import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWorkspaceLimitRequests1795560000000 implements MigrationInterface {
  name = 'CreateWorkspaceLimitRequests1795560000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE "workspace_limit_requests" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "workspace_id" uuid NOT NULL, "feature_code" character varying(64) NOT NULL, "requested_amount" integer NOT NULL, "reason" character varying(1000) NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'PENDING', "requested_by" uuid, "granted_amount" integer, "rejection_reason" character varying(1000), "reviewed_by" uuid, "reviewed_at" TIMESTAMP WITH TIME ZONE, "plan_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_workspace_limit_requests" PRIMARY KEY ("id"), CONSTRAINT "CHK_workspace_limit_requests_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED')), CONSTRAINT "CHK_workspace_limit_requests_requested_amount" CHECK ("requested_amount" > 0), CONSTRAINT "CHK_workspace_limit_requests_approved" CHECK ("status" <> 'APPROVED' OR ("granted_amount" > 0 AND "plan_id" IS NOT NULL)))`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX "UQ_workspace_limit_requests_pending" ON "workspace_limit_requests" ("workspace_id", "feature_code") WHERE "status" = 'PENDING'`,
    );
    await runner.query(
      `CREATE INDEX "IDX_workspace_limit_requests_workspace_created_at" ON "workspace_limit_requests" ("workspace_id", "created_at")`,
    );
    await runner.query(
      `CREATE INDEX "IDX_workspace_limit_requests_status_created_at" ON "workspace_limit_requests" ("status", "created_at")`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD CONSTRAINT "FK_workspace_limit_requests_workspace" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD CONSTRAINT "FK_workspace_limit_requests_requested_by" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD CONSTRAINT "FK_workspace_limit_requests_reviewed_by" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" ADD CONSTRAINT "FK_workspace_limit_requests_plan" FOREIGN KEY ("plan_id") REFERENCES "billing_plans"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP CONSTRAINT "FK_workspace_limit_requests_plan"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP CONSTRAINT "FK_workspace_limit_requests_reviewed_by"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP CONSTRAINT "FK_workspace_limit_requests_requested_by"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_limit_requests" DROP CONSTRAINT "FK_workspace_limit_requests_workspace"`,
    );
    await runner.query(
      `DROP INDEX "public"."IDX_workspace_limit_requests_status_created_at"`,
    );
    await runner.query(
      `DROP INDEX "public"."IDX_workspace_limit_requests_workspace_created_at"`,
    );
    await runner.query(
      `DROP INDEX "public"."UQ_workspace_limit_requests_pending"`,
    );
    await runner.query(`DROP TABLE "workspace_limit_requests"`);
  }
}
