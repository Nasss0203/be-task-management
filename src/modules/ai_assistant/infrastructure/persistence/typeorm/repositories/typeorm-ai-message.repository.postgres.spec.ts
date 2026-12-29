import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { DATABASE_ENTITIES } from 'src/database/entities';
import { AiMessage } from 'src/modules/ai_assistant/domain/entities/ai-message.entity';
import { AiMessageRole } from 'src/modules/ai_assistant/domain/enums/ai-message-role.enum';
import { TypeOrmAiMessageRepository } from './typeorm-ai-message.repository';

const url = process.env.AI_MESSAGE_TEST_DATABASE_URL;
const describePostgres =
  process.env.RUN_AI_MESSAGE_PG_E2E === '1' ? describe : describe.skip;

describePostgres('TypeOrmAiMessageRepository with real PostgreSQL', () => {
  let db: DataSource;
  let repository: TypeOrmAiMessageRepository;

  beforeAll(async () => {
    if (!url) throw new Error('AI_MESSAGE_TEST_DATABASE_URL is required');
    const databaseName = decodeURIComponent(new URL(url).pathname.slice(1));
    if (!databaseName.endsWith('_test'))
      throw new Error('Refusing to run against a non-test database');
    db = new DataSource({
      type: 'postgres',
      url,
      synchronize: false,
      migrationsRun: false,
      entities: DATABASE_ENTITIES,
      extra: { max: 1 },
    });
    await db.initialize();
    await db.query(`
      CREATE TEMP TABLE ai_messages (
        id uuid PRIMARY KEY, conversation_id uuid NOT NULL, role text NOT NULL,
        content text NOT NULL, metadata jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    repository = new TypeOrmAiMessageRepository(db);
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });

  it('returns only the newest messages of one conversation, newest first', async () => {
    const conversationId = randomUUID();
    const save = (owner: string, content: string, second: number) =>
      repository.save(
        AiMessage.create({
          conversationId: owner,
          role: AiMessageRole.USER,
          content,
          metadata: { capability: 'GENERAL_QUESTION', requestId: content },
          createdAt: new Date(Date.UTC(2026, 11, 29, 8, 0, second)),
        }),
      );
    for (const second of [1, 2, 3, 4, 5, 6])
      await save(conversationId, `message ${second}`, second);
    await save(randomUUID(), 'another conversation', 9);

    const latest = await repository.findLatestByConversationId(
      conversationId,
      4,
    );

    expect(latest.map((message) => message.getContent())).toEqual([
      'message 6',
      'message 5',
      'message 4',
      'message 3',
    ]);
    expect(latest[0].getMetadata()).toEqual({
      capability: 'GENERAL_QUESTION',
      requestId: 'message 6',
    });
  });

  it('keeps both messages of a turn saved at the same instant', async () => {
    const conversationId = randomUUID();
    const createdAt = new Date('2026-12-29T08:00:00.000Z');
    for (const role of [AiMessageRole.USER, AiMessageRole.ASSISTANT])
      await repository.save(
        AiMessage.create({ conversationId, role, content: role, createdAt }),
      );
    const latest = await repository.findLatestByConversationId(
      conversationId,
      4,
    );
    expect(latest.map((message) => message.getRole()).sort()).toEqual(
      [AiMessageRole.ASSISTANT, AiMessageRole.USER].sort(),
    );
  });
});
