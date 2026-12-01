import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import type { DataSource } from 'typeorm';
import source from '../src/database/data-source';
import {
  migrationHistory,
  readOnlyDataSource,
} from '../src/database/migration-safety';
import { readSuperAdminEnvironment } from '../src/database/seeds/super-admin.seed';

const SEEDS = [
  'src/database/seeds/billing-catalog.seed.ts',
  'src/database/seeds/template-categories.seed.ts',
  'src/database/seeds/super-admin.seed.ts',
];

type DatabaseReader = Pick<DataSource, 'query'>;
type RunScript = (
  script: string,
  args?: string[],
  allowDestructive?: boolean,
) => void;

export async function assertFreshlyBootstrapped(
  db: DatabaseReader,
): Promise<void> {
  if ((await migrationHistory(db as DataSource)).length)
    throw new Error('Init refused: migration history already exists');

  const tables: { name: string }[] = await db.query(
    `SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
  );
  if (!tables.length)
    throw new Error('Init refused: the baseline has not been applied');

  for (const { name } of tables) {
    const [{ hasRows }]: { hasRows: boolean }[] = await db.query(
      `SELECT EXISTS (SELECT 1 FROM public.${name}) AS "hasRows"`,
    );
    if (hasRows)
      throw new Error(`Init refused: table ${name} already contains data`);
  }
}

export async function initDatabase(
  args: string[],
  run: RunScript,
  verifyFresh: () => Promise<void>,
): Promise<void> {
  readSuperAdminEnvironment(process.env);
  run('scripts/baseline-tools.ts', ['bootstrap', ...args]);
  if (!args.includes('--apply')) return;

  await verifyFresh();
  run('scripts/local-migration.ts', ['run'], true);
  for (const seed of SEEDS) run(seed);
}

function runScript(
  script: string,
  args: string[] = [],
  allowDestructive = false,
): void {
  const result = spawnSync(
    process.execPath,
    [
      '-r',
      'ts-node/register',
      '-r',
      'tsconfig-paths/register',
      join(process.cwd(), script),
      ...args,
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        MIGRATION_ALLOW_DESTRUCTIVE: allowDestructive ? '1' : '0',
      },
    },
  );
  if (result.status !== 0)
    throw new Error(
      `Init stopped at ${script}. Do not rerun or reset the database before checking its state.`,
    );
}

async function verifyConfiguredDatabase(): Promise<void> {
  const db = readOnlyDataSource(source.options);
  try {
    await db.initialize();
    await assertFreshlyBootstrapped(db);
  } finally {
    if (db.isInitialized) await db.destroy();
  }
}

if (require.main === module) {
  initDatabase(
    process.argv.slice(2),
    runScript,
    verifyConfiguredDatabase,
  ).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Init failed');
    process.exitCode = 1;
  });
}
