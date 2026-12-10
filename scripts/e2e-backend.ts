import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { DataSource } from 'typeorm';

const TARGET = {
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_NAME: 'taskmanly_e2e_test',
};
const TEST_EMAIL_DOMAIN = '@e2e.example.test';
const FRONTEND_URL = 'http://localhost:3100';
const ADMIN_URL = 'http://localhost:3200';
const CLOSED_HOST = '127.0.0.1';
const CLOSED_PORT = '1';
const DATABASE_CREDENTIALS = ['DB_USER', 'DB_PASSWORD'];

const randomSecret = () => randomBytes(32).toString('base64');

function assertTarget(): void {
  for (const [key, expected] of Object.entries(TARGET)) {
    if (process.env[key] !== expected)
      throw new Error(`E2E refused: ${key} must be ${expected}`);
  }
}

function applyTestEnvironment(): void {
  const overrides: Record<string, string> = {
    ...TARGET,
    NODE_ENV: 'test',
    PORT: '8081',
    APP_PORT: '8081',
    REDIS_HOST: '127.0.0.1',
    REDIS_PORT: '6380',
    CLIENT_URL: FRONTEND_URL,
    FRONTEND_URL,
    ADMIN_CLIENT_URL: ADMIN_URL,
    PUBLIC_SITE_DOMAIN: '',
    DB_SYNCHRONIZE: 'false',
    OUTBOX_PROCESSING_ENABLED: 'false',
    AI_EMBEDDING_INDEXER_ENABLED: 'false',
    AI_ASK_LOG_TEXT: 'false',
    AI_SERVICE_BASE_URL: `http://${CLOSED_HOST}:${CLOSED_PORT}`,
    AI_SERVICE_TIMEOUT_MS: '1000',
    HOST_EMAIL: CLOSED_HOST,
    PORT_EMAIL: CLOSED_PORT,
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_ACCESS_TOKEN_SECRET: randomSecret(),
    SHARE_LINK_SECRET: randomSecret(),
    TOKEN_ENCRYPTION_KEY: randomSecret(),
    TEMPLATE_RENDER_FRONTEND_URL: FRONTEND_URL,
    TEMPLATE_RENDER_INTERNAL_KEY: randomSecret(),
    STRIPE_SECRET_KEY: 'sk_test_disabled',
    STRIPE_WEBHOOK_SECRET: 'disabled',
    STRIPE_CHECKOUT_SUCCESS_URL: FRONTEND_URL,
    STRIPE_CHECKOUT_CANCEL_URL: FRONTEND_URL,
    AWS_REGION: 'us-east-1',
  };
  const envFile = join(process.cwd(), '.env');
  const configuredNames = existsSync(envFile)
    ? [
        ...readFileSync(envFile, 'utf8').matchAll(
          /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/gm,
        ),
      ].map((match) => match[1])
    : [];
  const requiredNames = [
    'AI_INTERNAL_TOKEN',
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY',
    'AWS_S3_BUCKET',
    'AWS_S3_PUBLIC_BASE_URL',
    'BILLING_FRONTEND_RESULT_URL',
    'GOOGLE_CALENDAR_REDIRECT_URI',
    'GOOGLE_CALLBACK_URL',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'SLACK_CLIENT_ID',
    'SLACK_CLIENT_SECRET',
    'SLACK_REDIRECT_URI',
    'SLACK_SIGNING_SECRET',
  ];
  for (const name of [...configuredNames, ...requiredNames]) {
    if (!DATABASE_CREDENTIALS.includes(name)) process.env[name] = 'disabled';
  }
  Object.assign(process.env, overrides);
  loadDotenv({ quiet: true });
}

async function withDatabase<T>(
  work: (db: DataSource) => Promise<T>,
): Promise<T> {
  const db = new DataSource({
    type: 'postgres',
    host: TARGET.DB_HOST,
    port: Number(TARGET.DB_PORT),
    database: TARGET.DB_NAME,
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    installExtensions: false,
  });
  await db.initialize();
  try {
    return await work(db);
  } finally {
    await db.destroy();
  }
}

async function count(
  db: DataSource,
  sql: string,
  parameters: string[] = [],
): Promise<number> {
  const rows: { count: number }[] = await db.query(sql, parameters);
  return rows[0].count;
}

function run(
  file: string,
  args: string[] = [],
  env: NodeJS.ProcessEnv = {},
  register = 'ts-node/register',
): void {
  const result = spawnSync(
    process.execPath,
    ['-r', register, '-r', 'tsconfig-paths/register', file, ...args],
    { env: { ...process.env, ...env }, stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error(`${file} failed`);
}

async function prepare(): Promise<void> {
  const isEmpty = await withDatabase(async (db) => {
    const tables = await count(
      db,
      `SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    if (tables === 0) return true;
    const otherUsers = await count(
      db,
      `SELECT count(*)::int AS count FROM public.users WHERE right(email, length($1)) <> $1`,
      [TEST_EMAIL_DOMAIN],
    );
    if (otherUsers > 0)
      throw new Error('E2E refused: the database has non-test users');
    return false;
  });

  if (isEmpty)
    run(
      'scripts/baseline-tools.ts',
      [
        'bootstrap',
        `--expect-host=${TARGET.DB_HOST}`,
        `--expect-port=${TARGET.DB_PORT}`,
        `--expect-database=${TARGET.DB_NAME}`,
        '--apply',
      ],
      { BASELINE_BOOTSTRAP_CONFIRM: 'EMPTY_DATABASE' },
    );
  run('scripts/local-migration.ts', ['run']);
  run('src/database/seeds/billing-catalog.seed.ts');
}

async function verifyEmail(email: string | undefined): Promise<void> {
  if (!email?.endsWith(TEST_EMAIL_DOMAIN))
    throw new Error('E2E refused: not a test account');
  const verified = await withDatabase(async (db) => {
    await db.query(
      `UPDATE public.users
       SET is_email_verified = true, email_verification_token = NULL, email_verification_expires = NULL
       WHERE email = $1`,
      [email],
    );
    return count(
      db,
      `SELECT count(*)::int AS count FROM public.users WHERE email = $1 AND is_email_verified`,
      [email],
    );
  });
  if (verified !== 1) throw new Error('E2E test account not found');
}

async function promoteAdmin(email: string | undefined): Promise<void> {
  if (!email?.endsWith(TEST_EMAIL_DOMAIN))
    throw new Error('E2E refused: not a test account');
  const promoted = await withDatabase(async (db) => {
    await db.query(
      `UPDATE public.users SET system_role = 'SYSTEM_ADMIN' WHERE email = $1`,
      [email],
    );
    return count(
      db,
      `SELECT count(*)::int AS count FROM public.users WHERE email = $1 AND system_role = 'SYSTEM_ADMIN'`,
      [email],
    );
  });
  if (promoted !== 1) throw new Error('E2E test account not found');
}

async function enablePublicSites(
  email: string | undefined,
  workspaceId: string | undefined,
): Promise<void> {
  if (!email?.endsWith(TEST_EMAIL_DOMAIN) || !workspaceId) {
    throw new Error('E2E refused: expected a test owner and workspace');
  }

  const updated = await withDatabase((db) =>
    count(
      db,
      `
      WITH updated AS (
        INSERT INTO public.workspace_subscriptions (id, workspace_id, plan_id, status)
        SELECT $3, workspace.id, plan.id, 'ACTIVE'
        FROM public.workspaces AS workspace
        JOIN public.users AS owner ON owner.id = workspace.created_by
        CROSS JOIN public.billing_plans AS plan
        WHERE workspace.id = $1
          AND owner.email = $2
          AND workspace.deleted_at IS NULL
          AND plan.code = 'PLUS'
        ON CONFLICT (workspace_id) DO UPDATE SET plan_id = EXCLUDED.plan_id, updated_at = NOW()
        RETURNING workspace_id
      )
      SELECT count(*)::int AS count FROM updated
    `,
      [workspaceId, email, randomUUID()],
    ),
  );

  if (updated !== 1) throw new Error('E2E test workspace not found');
}

async function main(): Promise<void> {
  assertTarget();
  applyTestEnvironment();
  const [command, argument, workspaceId] = process.argv.slice(2);
  if (command === 'prepare') return prepare();
  if (command === 'verify-email') return verifyEmail(argument);
  if (command === 'promote-admin') return promoteAdmin(argument);
  if (command === 'enable-public-sites')
    return enablePublicSites(argument, workspaceId);
  if (command === 'start')
    return run('src/main.ts', [], {}, 'ts-node/register/transpile-only');
  throw new Error(
    'Use prepare, start, verify-email <email>, promote-admin <email>, or enable-public-sites <email> <workspace-id>',
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'E2E backend failed');
  process.exitCode = 1;
});
