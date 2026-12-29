import { DataSource } from 'typeorm';

import { TypeOrmAdminAiReader } from './typeorm-admin-ai.reader';

const url = process.env.ADMIN_AI_READER_TEST_DATABASE_URL;
const describePostgres =
  process.env.RUN_ADMIN_AI_READER_PG_E2E === '1' ? describe : describe.skip;

describePostgres('TypeOrmAdminAiReader daily tokens on PostgreSQL', () => {
  let db: DataSource;
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const at = (offsetMs: number) => new Date(dayStart.getTime() + offsetMs);
  const DAY = 24 * 60 * 60 * 1000;
  const dateOf = (offsetMs: number) => at(offsetMs).toISOString().slice(0, 10);

  beforeAll(async () => {
    if (!url) {
      throw new Error('ADMIN_AI_READER_TEST_DATABASE_URL is required');
    }
    const { hostname, pathname } = new URL(url);
    if (
      !['localhost', '127.0.0.1'].includes(hostname) ||
      !pathname.endsWith('_test')
    ) {
      throw new Error('Refusing to run against a non-local test database');
    }
    db = new DataSource({
      type: 'postgres',
      url,
      entities: [],
      extra: { max: 1 },
    });
    await db.initialize();
    await db.query(`
      SET TIME ZONE 'Asia/Ho_Chi_Minh';
      CREATE TEMP TABLE workspaces (id uuid, name text);
      CREATE TEMP TABLE ai_ask_events (outcome text, status text, created_at timestamptz);
      CREATE TEMP TABLE ai_generations (
        id uuid DEFAULT gen_random_uuid(), status text, capability text,
        error_code text, workspace_id uuid, created_at timestamptz
      );
      CREATE TEMP TABLE ai_usage (
        generation_id uuid, workspace_id uuid, provider text, model text,
        prompt_tokens int, completion_tokens int, total_tokens int,
        estimated_cost numeric, currency text, created_at timestamptz
      );
    `);
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });

  it('sums tokens per UTC day without counting a request twice', async () => {
    const requests: Array<[string, Date]> = [
      ['FAILED', at(-1)],
      ['COMPLETED', at(0)],
      ['COMPLETED', at(0)],
    ];
    for (const [status, createdAt] of requests) {
      await db.query(
        `INSERT INTO ai_generations (status, capability, created_at) VALUES ($1, 'writing.improve', $2)`,
        [status, createdAt],
      );
    }
    const calls: Array<[number, number, Date]> = [
      [7, 3, at(-1)],
      [100, 20, at(0)],
      [50, 10, at(0)],
      [999, 999, at(-2 * DAY - 1)],
    ];
    for (const [prompt, completion, createdAt] of calls) {
      await db.query(
        `INSERT INTO ai_usage (provider, model, prompt_tokens, completion_tokens, total_tokens, created_at)
         VALUES ('ollama', 'test-model', $1, $2, $3, $4)`,
        [prompt, completion, prompt + completion, createdAt],
      );
    }

    const { byDay, tokens } = await new TypeOrmAdminAiReader(db).getOverview(
      at(-2 * DAY),
    );

    expect(byDay).toEqual([
      {
        date: dateOf(-2 * DAY),
        total: 0,
        failed: 0,
        promptTokens: 0,
        completionTokens: 0,
      },
      {
        date: dateOf(-DAY),
        total: 1,
        failed: 1,
        promptTokens: 7,
        completionTokens: 3,
      },
      {
        date: dateOf(0),
        total: 2,
        failed: 0,
        promptTokens: 150,
        completionTokens: 30,
      },
    ]);
    expect(tokens).toEqual({ prompt: 157, completion: 33, total: 190 });
  });
});
