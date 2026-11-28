import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWorkspaceExports1795610000000 implements MigrationInterface {
  name = 'CreateWorkspaceExports1795610000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE "workspace_exports" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "workspace_id" uuid NOT NULL, "requested_by" uuid NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'QUEUED', "file_key" character varying(512), "file_size" bigint, "page_count" integer NOT NULL DEFAULT 0, "database_count" integer NOT NULL DEFAULT 0, "attachment_count" integer NOT NULL DEFAULT 0, "skipped_count" integer NOT NULL DEFAULT 0, "error_message" character varying(500), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "started_at" TIMESTAMP WITH TIME ZONE, "finished_at" TIMESTAMP WITH TIME ZONE, "expires_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_workspace_exports" PRIMARY KEY ("id"), CONSTRAINT "CHK_workspace_exports_status" CHECK ("status" IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'EXPIRED')))`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX "UQ_workspace_exports_active" ON "workspace_exports" ("workspace_id", "requested_by") WHERE "status" IN ('QUEUED', 'RUNNING')`,
    );
    await runner.query(
      `CREATE INDEX "IDX_workspace_exports_workspace_user_created_at" ON "workspace_exports" ("workspace_id", "requested_by", "created_at")`,
    );
    await runner.query(
      `CREATE INDEX "IDX_workspace_exports_status_expires_at" ON "workspace_exports" ("status", "expires_at")`,
    );
    await runner.query(
      `ALTER TABLE "workspace_exports" ADD CONSTRAINT "FK_workspace_exports_workspace" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await runner.query(
      `ALTER TABLE "workspace_exports" ADD CONSTRAINT "FK_workspace_exports_requested_by" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "workspace_exports" DROP CONSTRAINT "FK_workspace_exports_requested_by"`,
    );
    await runner.query(
      `ALTER TABLE "workspace_exports" DROP CONSTRAINT "FK_workspace_exports_workspace"`,
    );
    await runner.query(
      `DROP INDEX "public"."IDX_workspace_exports_status_expires_at"`,
    );
    await runner.query(
      `DROP INDEX "public"."IDX_workspace_exports_workspace_user_created_at"`,
    );
    await runner.query(`DROP INDEX "public"."UQ_workspace_exports_active"`);
    await runner.query(`DROP TABLE "workspace_exports"`);
  }
}
