import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropFormQuiz1795590000000 implements MigrationInterface {
  name = 'DropFormQuiz1795590000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "page_blocks" SET "data_config" = "data_config" - 'quiz' WHERE "data_config" ? 'quiz'`,
    );
    await runner.query(`DROP TABLE "form_quiz_attempts"`);
    await runner.query(`DROP TABLE "form_answer_keys"`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE "form_answer_keys" ("field_block_id" uuid NOT NULL, "correct_value" jsonb NOT NULL, "points" integer NOT NULL, CONSTRAINT "PK_6bfbed223502a0b75f6e098e0ac" PRIMARY KEY ("field_block_id"))`,
    );
    await runner.query(
      `CREATE TABLE "form_quiz_attempts" ("id" uuid NOT NULL, "section_block_id" uuid NOT NULL, "user_id" uuid NOT NULL, "attempt_no" integer NOT NULL, "row_id" uuid, "score" integer NOT NULL, "max_score" integer NOT NULL, "results" jsonb NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_form_quiz_attempts_section_user_attempt" UNIQUE ("section_block_id", "user_id", "attempt_no"), CONSTRAINT "PK_647ba43796744cf569bd5e7634e" PRIMARY KEY ("id"))`,
    );
    await runner.query(
      `CREATE INDEX "IDX_form_quiz_attempts_row_id" ON "form_quiz_attempts" ("row_id")`,
    );
    await runner.query(
      `ALTER TABLE "form_answer_keys" ADD CONSTRAINT "CHK_form_answer_keys_points_positive" CHECK ("points" > 0)`,
    );
    await runner.query(
      `ALTER TABLE "form_answer_keys" ADD CONSTRAINT "FK_6bfbed223502a0b75f6e098e0ac" FOREIGN KEY ("field_block_id") REFERENCES "page_blocks"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await runner.query(
      `ALTER TABLE "form_quiz_attempts" ADD CONSTRAINT "FK_ca0d3f309683bf9cc6afa2fe213" FOREIGN KEY ("section_block_id") REFERENCES "page_blocks"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await runner.query(
      `ALTER TABLE "form_quiz_attempts" ADD CONSTRAINT "FK_a31559b54f701319c26bde914b9" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await runner.query(
      `ALTER TABLE "form_quiz_attempts" ADD CONSTRAINT "FK_b2a6d2b6aa74fba97186ef7584b" FOREIGN KEY ("row_id") REFERENCES "database_rows"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }
}
