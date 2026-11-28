import { MigrationInterface, QueryRunner } from 'typeorm';

const BLOCK_TYPES = [
  'TEXT',
  'HEADER',
  'QUOTE',
  'DIVIDER',
  'CODE',
  'TODO',
  'BULLETED_LIST',
  'NUMBERED_LIST',
  'CALLOUT',
  'TABLE_OF_CONTENTS',
  'IMAGE',
  'VIDEO',
  'FILE',
  'BOOKMARK',
  'EMBED',
  'FIGMA',
  'GITHUB_GIST',
  'GOOGLE_MAPS',
  'TWEET',
  'DATABASE_VIEW',
  'TABLE_SIMPLE',
  'MERMAID',
  'BUTTON',
  'TOGGLE',
  'COLUMN_LIST',
  'COLUMN',
  'SECTION',
  'AUDIO',
];

const TABLES = [
  { table: 'page_blocks', enumName: 'page_blocks_type_enum' },
  { table: 'page_template_blocks', enumName: 'page_template_blocks_type_enum' },
];

export class DropForm1795600000000 implements MigrationInterface {
  name = 'DropForm1795600000000';

  async up(runner: QueryRunner): Promise<void> {
    const values = BLOCK_TYPES.map((value) => `'${value}'`).join(', ');

    for (const { table, enumName } of TABLES) {
      await runner.query(`DELETE FROM "${table}" WHERE "type" = 'FORM_FIELD'`);
      await runner.query(
        `UPDATE "${table}" SET "data_config" = "data_config" - 'form' WHERE "type" = 'SECTION' AND "data_config" ? 'form'`,
      );
      await runner.query(
        `ALTER TYPE "public"."${enumName}" RENAME TO "${enumName}_old"`,
      );
      await runner.query(`CREATE TYPE "public"."${enumName}" AS ENUM(${values})`);
      await runner.query(
        `ALTER TABLE "${table}" ALTER COLUMN "type" TYPE "public"."${enumName}" USING "type"::text::"public"."${enumName}"`,
      );
      await runner.query(`DROP TYPE "public"."${enumName}_old"`);
    }
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const { enumName } of TABLES) {
      await runner.query(
        `ALTER TYPE "public"."${enumName}" ADD VALUE IF NOT EXISTS 'FORM_FIELD' BEFORE 'AUDIO'`,
      );
    }
  }
}
