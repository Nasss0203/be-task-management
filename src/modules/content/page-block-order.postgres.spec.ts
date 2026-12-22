import { DataSource, EntityManager } from 'typeorm';

import { TypeOrmUnitOfWork } from 'src/common/helper/unit-work.typeorm';
import {
  createPage,
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';
import { AiPageContextTransactionLockService } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/ai-page-context-transaction-lock.service';
import { PageBlockType } from 'src/shared/domain/page-block-type.enum';
import { CreatePageBlockCommand } from './application/commands/page-block/create-page-block/create-page-block.command';
import { CreatePageBlockHandler } from './application/commands/page-block/create-page-block/create-page-block.handler';
import { MovePageBlockCommand } from './application/commands/page-block/move-page-block/move-page-block.command';
import { MovePageBlockHandler } from './application/commands/page-block/move-page-block/move-page-block.handler';
import { UpdatePageBlockCommand } from './application/commands/page-block/update-page-block/update-page-block.command';
import { UpdatePageBlockHandler } from './application/commands/page-block/update-page-block/update-page-block.handler';
import { PageBlockColumnCleanupService } from './application/services/page-block-column-cleanup.service';
import { PageBlockOrderingService } from './application/services/page-block-ordering.service';
import { PageBlockRowScopeService } from './application/services/page-block-row-scope.service';
import { PageBlockOrmEntity } from './infrastructure/persistence/typeorm/entities/page-block.orm-entity';
import { PageOrmEntity } from './infrastructure/persistence/typeorm/entities/page.orm-entity';
import { TypeOrmPageBlockRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page-block.repository';
import { TypeOrmPageRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-page.repository';

describe('Page block order on PostgreSQL', () => {
  const activity = { record: jest.fn(() => Promise.resolve()) };
  const mentions = { afterSave: jest.fn(() => Promise.resolve()) };
  const realtime = { publish: jest.fn() };
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let workspaceId: string;
  let userId: string;
  let pageId: string;
  let pages = 0;
  let blocks: TypeOrmPageBlockRepository;
  let create: CreatePageBlockHandler;
  let update: UpdatePageBlockHandler;
  let move: MovePageBlockHandler;

  const addBlocks = (count: number) =>
    db.query(
      `INSERT INTO page_blocks (page_id, type, title, order_index, created_by)
       SELECT $1, 'TEXT', 'block ' || i, i, $2 FROM generate_series(0, $3::int - 1) i`,
      [pageId, userId, count],
    );

  const storedBlocks = () =>
    db.query<{ id: string; title: string | null; order_index: number }[]>(
      `SELECT id, title, order_index FROM page_blocks
       WHERE page_id = $1 AND deleted_at IS NULL ORDER BY order_index`,
      [pageId],
    );

  const createBlock = (afterBlockId?: string) =>
    create.execute(
      new CreatePageBlockCommand({
        pageId,
        type: PageBlockType.TEXT,
        createdBy: userId,
        title: 'new',
        afterBlockId,
      }),
    );

  const sequence = (length: number) => Array.from({ length }, (_, i) => i);

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect({ poolSize: 12 });
    userId = await createUser(db, 'owner');
    workspaceId = await createWorkspace(db, userId, 'blocks');

    const uow = new TypeOrmUnitOfWork(db);
    const pageRepository = new TypeOrmPageRepository(
      db.getRepository(PageOrmEntity),
      { notify: jest.fn() },
    );
    blocks = new TypeOrmPageBlockRepository(
      db.getRepository(PageBlockOrmEntity),
    );
    const ordering = new PageBlockOrderingService(blocks);
    create = new CreatePageBlockHandler(
      blocks,
      uow,
      pageRepository,
      activity,
      new PageBlockRowScopeService({} as never, {} as never),
      mentions as never,
      realtime as never,
    );
    update = new UpdatePageBlockHandler(
      blocks,
      uow,
      pageRepository,
      activity,
      mentions as never,
      realtime as never,
    );
    move = new MovePageBlockHandler(
      blocks,
      uow,
      ordering,
      pageRepository,
      activity,
      new PageBlockColumnCleanupService(blocks, ordering),
      realtime as never,
    );
  }, 90000);

  beforeEach(async () => {
    pageId = await createPage(db, workspaceId, userId, `page-${++pages}`);
  });

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  it('accepts ten blocks appended at the same time', async () => {
    await addBlocks(5);

    await Promise.all(sequence(10).map(() => createBlock()));

    const stored = await storedBlocks();
    expect(stored.map((block) => block.order_index)).toEqual(sequence(15));
  });

  it('accepts blocks inserted at the same place while others move and are edited', async () => {
    await addBlocks(5);
    const [first, second, third] = await storedBlocks();

    await Promise.all([
      ...sequence(4).map(() => createBlock(first.id)),
      move.execute(
        new MovePageBlockCommand(
          second.id,
          { target_order_index: 0, target_parent_block_id: null },
          userId,
        ),
      ),
      update.execute(
        new UpdatePageBlockCommand(third.id, { title: 'edited' }, userId),
      ),
    ]);

    const stored = await storedBlocks();
    expect(stored).toHaveLength(9);
    expect(new Set(stored.map((block) => block.order_index)).size).toBe(9);
    expect(stored.find((block) => block.id === third.id)!.title).toBe('edited');
  });

  it('makes room at the top of a 300-block page with two updates', async () => {
    await addBlocks(300);
    const before = await storedBlocks();

    await db.transaction(async (manager) => {
      const shifts = jest.spyOn(manager.queryRunner!, 'query');
      await blocks.shiftSiblingOrderIndexes(pageId, null, null, 0, manager);
      expect(shifts.mock.calls.map(([sql]) => sql.split(' ')[0])).toEqual([
        'UPDATE',
        'UPDATE',
      ]);
    });

    expect(await storedBlocks()).toEqual(
      before.map((block) => ({
        ...block,
        order_index: block.order_index + 1,
      })),
    );
  });

  it('does not deadlock when a block is added while AI applies its plan', async () => {
    await addBlocks(3);
    const uow = new TypeOrmUnitOfWork(db);
    const aiLock = new AiPageContextTransactionLockService();
    let personHasTheLock: () => void;
    const personIsInside = new Promise<void>(
      (resolve) => (personHasTheLock = resolve),
    );
    const lockPageOrder = blocks.lockPageOrder.bind(
      blocks,
    ) as typeof blocks.lockPageOrder;
    const lock = jest
      .spyOn(blocks, 'lockPageOrder')
      .mockImplementationOnce(async (id, context) => {
        await lockPageOrder(id, context);
        personHasTheLock();
        await new Promise((resolve) => setTimeout(resolve, 300));
      });

    const person = createBlock();
    await personIsInside;
    const ai = uow.runInTransaction(async (context) => {
      await aiLock.lock(pageId, context as EntityManager, userId);
      await createBlock();
    });
    await Promise.all([person, ai]);
    lock.mockRestore();

    const stored = await storedBlocks();
    expect(stored.map((block) => block.order_index)).toEqual(sequence(5));
  });
});
