import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { TypeOrmUnitOfWork } from 'src/common/helper/unit-work.typeorm';
import {
  createPage,
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';
import { AddPropertyCommand } from './application/commands/add-property/add-property.command';
import { AddPropertyHandler } from './application/commands/add-property/add-property.handler';
import { ChangeDatabaseRowParentCommand } from './application/commands/change-database-row-parent/change-database-row-parent.command';
import { ChangeDatabaseRowParentHandler } from './application/commands/change-database-row-parent/change-database-row-parent.handler';
import { SetRowValueCommand } from './application/commands/set-row-value/set-row-value.command';
import { SetRowValueHandler } from './application/commands/set-row-value/set-row-value.handler';
import { Database } from './domain/aggregates/database/database.aggregate';
import { DatabaseRow } from './domain/aggregates/row/database-row.aggregate';
import type { RowValueData } from './domain/aggregates/row/row-value.type';
import { PropertyType } from './domain/enums/property-type.enum';
import { DatabasePropertyOrmEntity } from './infrastructure/persistence/typeorm/entities/database-property.orm-entity';
import { DatabaseRowOrmEntity } from './infrastructure/persistence/typeorm/entities/database-row.orm-entity';
import { DatabaseOrmEntity } from './infrastructure/persistence/typeorm/entities/database.orm-entity';
import { PropertyOptionOrmEntity } from './infrastructure/persistence/typeorm/entities/property-option.orm-entity';
import { RowValueOrmEntity } from './infrastructure/persistence/typeorm/entities/row-value.orm-entity';
import { TypeOrmDatabaseRowRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-database-row.repository';
import { TypeOrmDatabaseRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-database.repository';

const UNIQUE_VALUES_MIGRATION = '1795660000000';

describe('Database row values on PostgreSQL', () => {
  const [databaseId, title, assignee, dueDate] = Array.from(
    { length: 4 },
    randomUUID,
  );
  const recorder = { record: jest.fn(() => Promise.resolve()) };
  const publisher = { publish: jest.fn() };
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let rowId: string;

  const databases = () =>
    new TypeOrmDatabaseRepository(
      db.getRepository(DatabaseOrmEntity),
      db.getRepository(DatabasePropertyOrmEntity),
      db.getRepository(PropertyOptionOrmEntity),
    );

  const rows = () =>
    new TypeOrmDatabaseRowRepository(
      db.getRepository(DatabaseRowOrmEntity),
      db.getRepository(RowValueOrmEntity),
    );

  const rowsReadTogether = (readers: number) => {
    const repository = rows();
    const findById = repository.findById.bind(
      repository,
    ) as typeof repository.findById;
    let waiting = readers;
    let open: () => void;
    const everyoneHasRead = new Promise<void>((resolve) => (open = resolve));
    jest.spyOn(repository, 'findById').mockImplementation(async (id) => {
      const row = await findById(id);
      if (--waiting === 0) open();
      await everyoneHasRead;
      return row;
    });
    return repository;
  };

  const setValue = (
    repository: TypeOrmDatabaseRowRepository,
    propertyId: string,
    value: RowValueData,
  ) =>
    new SetRowValueHandler(
      databases(),
      repository,
      recorder as never,
      publisher as never,
    ).execute(new SetRowValueCommand(rowId, propertyId, value));

  const storedValues = async () =>
    Object.fromEntries(
      (
        await db.query<{ property_id: string; value: unknown }[]>(
          `SELECT property_id, value FROM database_row_values WHERE row_id = $1`,
          [rowId],
        )
      ).map((row) => [row.property_id, row.value]),
    );

  const createRow = async () => {
    const id = randomUUID();
    await rows().save(DatabaseRow.create({ id, databaseId }));
    return id;
  };

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect({ migrationsBefore: UNIQUE_VALUES_MIGRATION });
    const userId = await createUser(db, 'owner');
    const workspaceId = await createWorkspace(db, userId, 'rows');
    await databases().save(
      Database.create({
        id: databaseId,
        pageId: await createPage(db, workspaceId, userId, 'tasks'),
        name: 'Tasks',
        titlePropertyId: title,
        assigneePropertyId: assignee,
        dueDatePropertyId: dueDate,
      }),
    );
  }, 90000);

  beforeEach(async () => {
    rowId = await createRow();
  });

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  it('makes cells unique, but stops when one already has two values', async () => {
    const insertTwice = () =>
      db.query(
        `INSERT INTO database_row_values (id, row_id, property_id, value)
         VALUES (gen_random_uuid(), $1, $2, '"first"'), (gen_random_uuid(), $1, $2, '"second"')`,
        [rowId, title],
      );
    await insertTwice();

    await expect(cluster.connect()).rejects.toThrow(
      'Cannot make database row values unique: 1 cell(s)',
    );
    const [{ count }] = await db.query<[{ count: number }]>(
      `SELECT count(*)::int AS count FROM database_row_values WHERE row_id = $1`,
      [rowId],
    );
    expect(count).toBe(2);

    await db.query(`DELETE FROM database_row_values WHERE row_id = $1`, [
      rowId,
    ]);
    await (await cluster.connect()).destroy();
    await expect(insertTwice()).rejects.toThrow(
      'UQ_database_row_values_row_property',
    );
  }, 60000);

  it('keeps both edits when two people change different cells of a filled row', async () => {
    await setValue(rows(), title, 'Old title');
    await setValue(rows(), assignee, ['old-person']);
    const together = rowsReadTogether(2);

    await Promise.all([
      setValue(together, title, 'New title'),
      setValue(together, assignee, ['new-person']),
    ]);

    expect(await storedValues()).toEqual({
      [title]: 'New title',
      [assignee]: ['new-person'],
    });
  });

  it('keeps all three cells when an empty row is filled in parallel', async () => {
    const together = rowsReadTogether(3);

    await Promise.all([
      setValue(together, title, 'Launch'),
      setValue(together, assignee, ['person']),
      setValue(together, dueDate, { start: '2026-12-22' }),
    ]);

    expect(await storedValues()).toEqual({
      [title]: 'Launch',
      [assignee]: ['person'],
      [dueDate]: { start: '2026-12-22' },
    });
  });

  it('stores one value when two people fill the same empty cell', async () => {
    const together = rowsReadTogether(2);

    const saved = await Promise.all([
      setValue(together, title, 'A'),
      setValue(together, title, 'B'),
    ]);

    const [cell, ...others] = await db.query<{ id: string; value: string }[]>(
      `SELECT id, value FROM database_row_values WHERE row_id = $1`,
      [rowId],
    );
    expect(others).toEqual([]);
    expect(['A', 'B']).toContain(cell.value);
    expect(saved.map((value) => value.getId())).toEqual([cell.id, cell.id]);
  });

  it('moves a row without writing back the cells it read', async () => {
    await setValue(rows(), title, 'Old title');
    const parentId = await createRow();
    const databaseRepository = databases();
    const findDatabase = databaseRepository.findById.bind(
      databaseRepository,
    ) as typeof databaseRepository.findById;
    jest
      .spyOn(databaseRepository, 'findById')
      .mockImplementation(async (id) => {
        await setValue(rows(), title, 'New title');
        return findDatabase(id);
      });

    await new ChangeDatabaseRowParentHandler(
      rows(),
      recorder as never,
      publisher as never,
      databaseRepository,
    ).execute(new ChangeDatabaseRowParentCommand(rowId, parentId));

    const row = await rows().findById(rowId);
    expect(row!.getParentRowId()).toBe(parentId);
    expect(await storedValues()).toEqual({ [title]: 'New title' });
  });

  it('gives a new status to existing rows without touching other cells', async () => {
    await setValue(rows(), title, 'Old title');
    const repository = rows();
    const findByDatabaseId = repository.findByDatabaseId.bind(
      repository,
    ) as typeof repository.findByDatabaseId;
    jest
      .spyOn(repository, 'findByDatabaseId')
      .mockImplementation(async (id) => {
        const loaded = await findByDatabaseId(id);
        await setValue(rows(), title, 'New title');
        return loaded;
      });

    const status = await new AddPropertyHandler(
      databases(),
      { findByDatabaseId: () => Promise.resolve([]) } as never,
      repository,
      recorder as never,
      publisher as never,
      new TypeOrmUnitOfWork(db),
    ).execute(
      new AddPropertyCommand(databaseId, 'Status', PropertyType.STATUS),
    );

    expect(await storedValues()).toEqual({
      [title]: 'New title',
      [status.id]: status.options[0].id,
    });
  });
});
