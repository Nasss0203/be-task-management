import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { DataSource } from 'typeorm';

import { TypeOrmUnitOfWork } from 'src/common/helper/unit-work.typeorm';
import {
  createPage,
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';
import { Activity } from 'src/modules/activity/infrastructure/persistence/typeorm/entities/activity.orm-entity';
import { TypeOrmActivityRepository } from 'src/modules/activity/infrastructure/persistence/typeorm/repositories/typeorm-activity.repository';
import { AiPageContextTransactionLockService } from 'src/modules/ai_assistant/infrastructure/persistence/typeorm/ai-page-context-transaction-lock.service';
import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import { AddPropertyOptionCommand } from './application/commands/add-property-option/add-property-option.command';
import { AddPropertyOptionHandler } from './application/commands/add-property-option/add-property-option.handler';
import { AddPropertyCommand } from './application/commands/add-property/add-property.command';
import { AddPropertyHandler } from './application/commands/add-property/add-property.handler';
import { CreateDatabaseViewCommand } from './application/commands/create-database-view/create-database-view.command';
import { CreateDatabaseViewHandler } from './application/commands/create-database-view/create-database-view.handler';
import { DeleteDatabaseViewCommand } from './application/commands/delete-database-view/delete-database-view.command';
import { DeleteDatabaseViewHandler } from './application/commands/delete-database-view/delete-database-view.handler';
import { DeletePropertyOptionCommand } from './application/commands/delete-property-option/delete-property-option.command';
import { DeletePropertyOptionHandler } from './application/commands/delete-property-option/delete-property-option.handler';
import { DeletePropertyCommand } from './application/commands/delete-property/delete-property.command';
import { DeletePropertyHandler } from './application/commands/delete-property/delete-property.handler';
import { DuplicateDatabaseViewCommand } from './application/commands/duplicate-database-view/duplicate-database-view.command';
import { DuplicateDatabaseViewHandler } from './application/commands/duplicate-database-view/duplicate-database-view.handler';
import { ImportDatabaseRowsCommand } from './application/commands/import-database-rows/import-database-rows.command';
import { ImportDatabaseRowsHandler } from './application/commands/import-database-rows/import-database-rows.handler';
import { RenameDatabaseViewCommand } from './application/commands/rename-database-view/rename-database-view.command';
import { RenameDatabaseViewHandler } from './application/commands/rename-database-view/rename-database-view.handler';
import { RenameDatabaseCommand } from './application/commands/rename-database/rename-database.command';
import { RenameDatabaseHandler } from './application/commands/rename-database/rename-database.handler';
import { RenamePropertyCommand } from './application/commands/rename-property/rename-property.command';
import { RenamePropertyHandler } from './application/commands/rename-property/rename-property.handler';
import { ReorderViewPropertiesCommand } from './application/commands/reorder-view-properties/reorder-view-properties.command';
import { ReorderViewPropertiesHandler } from './application/commands/reorder-view-properties/reorder-view-properties.handler';
import { SetViewFiltersCommand } from './application/commands/set-view-filters/set-view-filters.command';
import { SetViewFiltersHandler } from './application/commands/set-view-filters/set-view-filters.handler';
import { SetViewGroupCommand } from './application/commands/set-view-group/set-view-group.command';
import { SetViewGroupHandler } from './application/commands/set-view-group/set-view-group.handler';
import { SetViewPropertyVisibilityCommand } from './application/commands/set-view-property-visibility/set-view-property-visibility.command';
import { SetViewPropertyVisibilityHandler } from './application/commands/set-view-property-visibility/set-view-property-visibility.handler';
import { SetViewPropertyWidthCommand } from './application/commands/set-view-property-width/set-view-property-width.command';
import { SetViewPropertyWidthHandler } from './application/commands/set-view-property-width/set-view-property-width.handler';
import { SetViewSortsCommand } from './application/commands/set-view-sorts/set-view-sorts.command';
import { SetViewSortsHandler } from './application/commands/set-view-sorts/set-view-sorts.handler';
import { UpdatePropertyOptionCommand } from './application/commands/update-property-option/update-property-option.command';
import { UpdatePropertyOptionHandler } from './application/commands/update-property-option/update-property-option.handler';
import { Database } from './domain/aggregates/database/database.aggregate';
import { DatabaseViewType } from './domain/enums/database-view-type.enum';
import { PropertyType } from './domain/enums/property-type.enum';
import { ActivityDatabaseActivityRecorder } from './infrastructure/activity/database-activity.recorder';
import { DatabasePropertyOrmEntity } from './infrastructure/persistence/typeorm/entities/database-property.orm-entity';
import { DatabaseRowOrmEntity } from './infrastructure/persistence/typeorm/entities/database-row.orm-entity';
import { DatabaseViewOrmEntity } from './infrastructure/persistence/typeorm/entities/database-view.orm-entity';
import { DatabaseOrmEntity } from './infrastructure/persistence/typeorm/entities/database.orm-entity';
import { PropertyOptionOrmEntity } from './infrastructure/persistence/typeorm/entities/property-option.orm-entity';
import { RowValueOrmEntity } from './infrastructure/persistence/typeorm/entities/row-value.orm-entity';
import { TypeOrmDatabasePeopleReader } from './infrastructure/persistence/typeorm/readers/typeorm-database-people.reader';
import { TypeOrmDatabaseRowRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-database-row.repository';
import { TypeOrmDatabaseViewRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-database-view.repository';
import { TypeOrmDatabaseRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-database.repository';

const ROUNDS = 5;

function handlersOn(db: DataSource) {
  const uow = new TypeOrmUnitOfWork(db);
  const databases = new TypeOrmDatabaseRepository(
    db.getRepository(DatabaseOrmEntity),
    db.getRepository(DatabasePropertyOrmEntity),
    db.getRepository(PropertyOptionOrmEntity),
  );
  const views = new TypeOrmDatabaseViewRepository(
    db.getRepository(DatabaseViewOrmEntity),
  );
  const rows = new TypeOrmDatabaseRowRepository(
    db.getRepository(DatabaseRowOrmEntity),
    db.getRepository(RowValueOrmEntity),
  );
  const recorder = new ActivityDatabaseActivityRecorder(
    new TypeOrmActivityRepository(db.getRepository(Activity), {
      notify: jest.fn(),
    }),
    databases,
  );
  const publisher = { publish: jest.fn() };
  const addProperty = new AddPropertyHandler(
    databases,
    views,
    rows,
    recorder,
    publisher,
    uow,
  );

  return {
    uow,
    databases,
    views,
    addProperty,
    addOption: new AddPropertyOptionHandler(
      databases,
      recorder,
      publisher,
      uow,
    ),
    renameProperty: new RenamePropertyHandler(
      databases,
      recorder,
      publisher,
      uow,
    ),
    updateOption: new UpdatePropertyOptionHandler(
      databases,
      recorder,
      publisher,
      uow,
    ),
    deleteProperty: new DeletePropertyHandler(
      databases,
      recorder,
      publisher,
      uow,
    ),
    deleteOption: new DeletePropertyOptionHandler(
      databases,
      rows,
      recorder,
      publisher,
      uow,
    ),
    renameDatabase: new RenameDatabaseHandler(
      databases,
      recorder,
      publisher,
      uow,
    ),
    importRows: new ImportDatabaseRowsHandler(
      databases,
      rows,
      new TypeOrmDatabasePeopleReader(db),
      recorder,
      publisher,
      uow,
      addProperty,
    ),
    createView: new CreateDatabaseViewHandler(databases, views, publisher, uow),
    duplicateView: new DuplicateDatabaseViewHandler(
      views,
      publisher,
      databases,
      uow,
    ),
    deleteView: new DeleteDatabaseViewHandler(views, publisher, databases, uow),
    renameView: new RenameDatabaseViewHandler(views, publisher, databases, uow),
    reorder: new ReorderViewPropertiesHandler(views, publisher, databases, uow),
    filter: new SetViewFiltersHandler(views, databases, publisher, uow),
    group: new SetViewGroupHandler(views, databases, publisher, uow),
    show: new SetViewPropertyVisibilityHandler(
      views,
      databases,
      publisher,
      uow,
    ),
    resize: new SetViewPropertyWidthHandler(views, publisher, databases, uow),
    sort: new SetViewSortsHandler(views, databases, publisher, uow),
  };
}

describe('Columns and views edited at the same time', () => {
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let run: ReturnType<typeof handlersOn>;
  let userId: string;
  let pageId: string;
  let databaseId: string;
  let title: string;
  let dueDate: string;
  let viewIds: string[];

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect();
    run = handlersOn(db);
    userId = await createUser(db, 'owner');
    const workspaceId = await createWorkspace(db, userId, 'schema');
    pageId = await createPage(db, workspaceId, userId, 'schema-page');
  }, 90000);

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  const createDatabaseWithTwoViews = async () => {
    databaseId = randomUUID();
    [title, dueDate] = [randomUUID(), randomUUID()];
    await run.databases.save(
      Database.create({
        id: databaseId,
        pageId,
        name: 'Tasks',
        titlePropertyId: title,
        assigneePropertyId: randomUUID(),
        dueDatePropertyId: dueDate,
      }),
    );
    viewIds = [];
    for (const name of ['Table', 'Second']) {
      const view = await run.createView.execute(
        new CreateDatabaseViewCommand(databaseId, name, DatabaseViewType.TABLE),
      );
      viewIds.push(view.id);
    }
  };

  const repeat = async (scenario: () => Promise<void>) => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await createDatabaseWithTwoViews();
      await scenario();
    }
  };

  const editDuringReadOf = async (
    repository: {
      findById(id: string, context?: PersistenceContext): Promise<unknown>;
    },
    slowEdit: () => Promise<unknown>,
    otherEdit: () => Promise<unknown>,
  ) => {
    let hasRead: () => void;
    const slowEditHasRead = new Promise<void>((resolve) => (hasRead = resolve));
    const other = slowEditHasRead.then(otherEdit);
    const findById = repository.findById.bind(
      repository,
    ) as typeof repository.findById;
    const spy = jest
      .spyOn(repository, 'findById')
      .mockImplementationOnce(async (...args) => {
        const found = await findById(...args);
        hasRead();
        await Promise.race([other, setTimeout(300)]);
        return found;
      });

    await Promise.all([slowEdit(), other]);
    spy.mockRestore();
  };

  const stored = async () => (await run.databases.findById(databaseId))!;

  const columnNames = async () =>
    (await stored()).getProperties().map((property) => property.getName());

  const addColumn = (name: string, type = PropertyType.TEXT) =>
    run.addProperty.execute(
      new AddPropertyCommand(databaseId, name, type, userId),
    );

  it('keeps both columns, in every view, when two people add one', async () => {
    await repeat(async () => {
      await Promise.all([addColumn('Notes'), addColumn('Points')]);

      const properties = (await stored()).getProperties();
      const ids = properties.map((property) => property.getId()).sort();
      expect(properties.map((property) => property.getPosition())).toEqual([
        '0',
        '1',
        '2',
        '3',
        '4',
      ]);
      for (const view of await run.views.findByDatabaseId(databaseId)) {
        const shown = view.getProperties();
        expect(shown.map((item) => item.getPropertyId()).sort()).toEqual(ids);
        expect(new Set(shown.map((item) => item.getPosition())).size).toBe(5);
      }
    });
  });

  it('adds a column name only once', async () => {
    await repeat(async () => {
      const results = await Promise.allSettled([
        addColumn('Notes'),
        addColumn(' notes '),
      ]);

      const failures = results.flatMap((result) =>
        result.status === 'rejected' ? [result.reason as unknown] : [],
      );
      expect(failures).toEqual([expect.any(ConflictException)]);
      expect(await columnNames()).toHaveLength(4);
    });
  });

  const renameDatabase = () =>
    run.renameDatabase.execute(
      new RenameDatabaseCommand(databaseId, 'Backlog', userId),
    );

  it('keeps a new column name and a new database name', async () => {
    await createDatabaseWithTwoViews();

    await editDuringReadOf(run.databases, renameDatabase, () =>
      run.renameProperty.execute(
        new RenamePropertyCommand(databaseId, dueDate, 'Deadline', userId),
      ),
    );

    expect((await stored()).getName()).toBe('Backlog');
    expect(await columnNames()).toContain('Deadline');
  });

  it('does not bring a deleted column back when the database is renamed', async () => {
    await createDatabaseWithTwoViews();
    const notes = await addColumn('Notes');

    await editDuringReadOf(run.databases, renameDatabase, () =>
      run.deleteProperty.execute(
        new DeletePropertyCommand(databaseId, notes.id, userId),
      ),
    );

    expect((await stored()).getName()).toBe('Backlog');
    expect(await columnNames()).not.toContain('Notes');
  });

  it('keeps a new column width and a new sort on one view', async () => {
    await createDatabaseWithTwoViews();
    const [viewId] = viewIds;
    const sorts = [{ propertyId: dueDate, direction: 'desc' as const }];

    await editDuringReadOf(
      run.views,
      () =>
        run.resize.execute(
          new SetViewPropertyWidthCommand(databaseId, viewId, title, 320),
        ),
      () =>
        run.sort.execute(new SetViewSortsCommand(databaseId, viewId, sorts)),
    );

    const view = (await run.views.findById(viewId))!;
    expect(view.getSorts()).toEqual(sorts);
    expect(
      view
        .getProperties()
        .find((item) => item.getPropertyId() === title)!
        .getWidth(),
    ).toBe(320);
  });

  it('keeps one view when two people each delete one of the last two', async () => {
    await repeat(async () => {
      const results = await Promise.allSettled(
        viewIds.map((viewId) =>
          run.deleteView.execute(
            new DeleteDatabaseViewCommand(databaseId, viewId),
          ),
        ),
      );

      expect(results.map(({ status }) => status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      expect(await run.views.findByDatabaseId(databaseId)).toHaveLength(1);
    });
  });

  it('leaves nothing behind when adding a column fails halfway', async () => {
    await createDatabaseWithTwoViews();
    const save = jest
      .spyOn(run.views, 'save')
      .mockRejectedValueOnce(new Error('view not saved'));

    await expect(addColumn('Stage', PropertyType.STATUS)).rejects.toThrow(
      'view not saved',
    );
    save.mockRestore();

    expect(await columnNames()).toHaveLength(3);
  });

  it('does not deadlock with an AI change on the same page', async () => {
    const aiLock = new AiPageContextTransactionLockService();

    await repeat(async () => {
      await db.query(`DELETE FROM page_blocks WHERE page_id = $1`, [pageId]);
      await db.query(
        `INSERT INTO page_blocks (page_id, type, title, created_by, data_config)
         VALUES ($1, 'DATABASE_VIEW', 'Tasks', $2, jsonb_build_object('database_id', $3::text))`,
        [pageId, userId, databaseId],
      );

      await Promise.all([
        run.uow.runInTransaction(async (context) => {
          await aiLock.lock(pageId, context, userId);
          await addColumn('From AI');
        }),
        addColumn('From a person'),
        run.renameView.execute(
          new RenameDatabaseViewCommand(databaseId, viewIds[0], 'Renamed'),
        ),
      ]);

      expect(await columnNames()).toEqual(
        expect.arrayContaining(['From AI', 'From a person']),
      );
    });
  });

  it('needs one connection for each of the 18 edits', async () => {
    await createDatabaseWithTwoViews();
    const single = await cluster.connect({ poolSize: 1 });
    const one = handlersOn(single);
    const [viewId] = viewIds;

    try {
      const stage = await one.addProperty.execute(
        new AddPropertyCommand(
          databaseId,
          'Stage',
          PropertyType.STATUS,
          userId,
        ),
      );
      const option = await one.addOption.execute(
        new AddPropertyOptionCommand(
          databaseId,
          stage.id,
          'Later',
          null,
          userId,
        ),
      );
      await one.updateOption.execute(
        new UpdatePropertyOptionCommand(
          databaseId,
          stage.id,
          option.getId(),
          'Someday',
          '#999999',
          userId,
        ),
      );
      await one.deleteOption.execute(
        new DeletePropertyOptionCommand(
          databaseId,
          stage.id,
          option.getId(),
          userId,
        ),
      );
      await one.renameProperty.execute(
        new RenamePropertyCommand(databaseId, stage.id, 'Phase', userId),
      );
      await one.renameDatabase.execute(
        new RenameDatabaseCommand(databaseId, 'Backlog', userId),
      );
      const imported = await one.importRows.execute(
        new ImportDatabaseRowsCommand(
          databaseId,
          userId,
          Buffer.from('Title,Assignee,Points\nFirst,owner,3\n'),
          [
            title,
            (await stored())
              .getProperties()
              .find((item) => item.getType() === PropertyType.PERSON)!
              .getId(),
            { type: PropertyType.NUMBER },
          ],
          'Asia/Ho_Chi_Minh',
          false,
        ),
      );
      expect(imported).toMatchObject({ createdRows: 1, errors: [] });
      await one.deleteProperty.execute(
        new DeletePropertyCommand(
          databaseId,
          imported.newProperties[0].propertyId,
          userId,
        ),
      );

      const board = await one.createView.execute(
        new CreateDatabaseViewCommand(
          databaseId,
          'Board',
          DatabaseViewType.BOARD,
        ),
      );
      await one.duplicateView.execute(
        new DuplicateDatabaseViewCommand(databaseId, board.id),
      );
      await one.deleteView.execute(
        new DeleteDatabaseViewCommand(databaseId, board.id),
      );
      await one.renameView.execute(
        new RenameDatabaseViewCommand(databaseId, viewId, 'Main'),
      );
      await one.reorder.execute(
        new ReorderViewPropertiesCommand(
          databaseId,
          viewId,
          (await run.views.findById(viewId))!
            .getProperties()
            .map((item) => item.getPropertyId())
            .reverse(),
        ),
      );
      await one.filter.execute(
        new SetViewFiltersCommand(databaseId, viewId, [
          { propertyId: title, operator: 'contains', value: 'F' },
        ]),
      );
      await one.group.execute(
        new SetViewGroupCommand(databaseId, viewId, stage.id),
      );
      await one.show.execute(
        new SetViewPropertyVisibilityCommand(
          databaseId,
          viewId,
          dueDate,
          false,
        ),
      );
      await one.resize.execute(
        new SetViewPropertyWidthCommand(databaseId, viewId, title, 240),
      );
      await one.sort.execute(
        new SetViewSortsCommand(databaseId, viewId, [
          { propertyId: title, direction: 'asc' },
        ]),
      );
    } finally {
      await single.destroy();
    }

    expect((await stored()).getName()).toBe('Backlog');
    expect(await columnNames()).toContain('Phase');
    expect(await run.views.findByDatabaseId(databaseId)).toHaveLength(3);
  });
});
