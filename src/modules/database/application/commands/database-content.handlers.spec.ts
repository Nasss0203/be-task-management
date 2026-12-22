import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseProperty } from '../../domain/aggregates/database/database-property.entity';
import { Database } from '../../domain/aggregates/database/database.aggregate';
import { PropertyOption } from '../../domain/aggregates/database/property-option.entity';
import { DatabaseRow } from '../../domain/aggregates/row/database-row.aggregate';
import {
  DatabaseView,
  type DatabaseViewSort,
} from '../../domain/aggregates/view/database-view.aggregate';
import { DatabaseViewType } from '../../domain/enums/database-view-type.enum';
import { PropertyType } from '../../domain/enums/property-type.enum';
import { CreateDatabaseRowCommand } from './create-database-row/create-database-row.command';
import { CreateDatabaseRowHandler } from './create-database-row/create-database-row.handler';
import { DeletePropertyOptionCommand } from './delete-property-option/delete-property-option.command';
import { DeletePropertyOptionHandler } from './delete-property-option/delete-property-option.handler';
import { MoveDatabaseRowCommand } from './move-database-row/move-database-row.command';
import { MoveDatabaseRowHandler } from './move-database-row/move-database-row.handler';
import { SetViewSortsCommand } from './set-view-sorts/set-view-sorts.command';
import { SetViewSortsHandler } from './set-view-sorts/set-view-sorts.handler';

const DATABASE = 'database-1';
const ACTOR = 'user-1';
const context = { transaction: true };

function setup() {
  const property = (
    id: string,
    type: PropertyType,
    options: PropertyOption[] = [],
  ) => new DatabaseProperty(id, DATABASE, id, type, false, true, '1', options);
  const database = Database.restore({
    id: DATABASE,
    pageId: 'page-1',
    name: 'Tasks',
    properties: [
      property('title', PropertyType.TITLE),
      property('status', PropertyType.STATUS, [
        new PropertyOption('done', 'Done', null, '10'),
        new PropertyOption('todo', 'To do', null, '2'),
      ]),
      property('empty-status', PropertyType.STATUS),
      property('choice', PropertyType.SELECT, [
        new PropertyOption('one', 'One', null, '1'),
      ]),
      property('people', PropertyType.PERSON),
    ],
  });
  const rows = [1, 2, 3].map((position) =>
    DatabaseRow.create({
      id: `row-${position}`,
      databaseId: DATABASE,
      position,
    }),
  );
  const otherRow = DatabaseRow.create({ id: 'other', databaseId: 'other-db' });
  const view = DatabaseView.create({
    id: 'view-1',
    databaseId: DATABASE,
    name: 'Table',
    type: DatabaseViewType.TABLE,
    position: '1',
  });

  const databases = {
    lockForUpdate: jest.fn(),
    findById: jest.fn((id: string) =>
      Promise.resolve(id === DATABASE ? database : null),
    ),
    deletePropertyOption: jest.fn().mockResolvedValue(undefined),
  };
  const rowRepository = {
    findById: jest.fn((id: string) =>
      Promise.resolve(
        [...rows, otherRow].find((row) => row.getId() === id) ?? null,
      ),
    ),
    findByDatabaseId: jest.fn(() => Promise.resolve(rows)),
    findMaxPosition: jest
      .fn<Promise<number | null>, [string, unknown?]>()
      .mockResolvedValue(3),
    isPropertyOptionInUse: jest.fn().mockResolvedValue(false),
    updatePositions: jest.fn().mockResolvedValue(undefined),
    save: jest.fn((row: DatabaseRow) => Promise.resolve(row)),
  };
  const views = {
    findById: jest.fn((id: string) =>
      Promise.resolve(id === view.getId() ? view : null),
    ),
    save: jest.fn((value: DatabaseView) => Promise.resolve(value)),
  };
  const activity = { record: jest.fn().mockResolvedValue(undefined) };
  const publisher = { publish: jest.fn() };
  const uow = {
    runInTransaction: (work: (received: unknown) => unknown) => work(context),
  };

  return {
    database,
    rows,
    view,
    databases,
    rowRepository,
    views,
    activity,
    publisher,
    create: (
      parentRowId: string | null = null,
      databaseId = DATABASE,
      received?: typeof context,
    ) =>
      new CreateDatabaseRowHandler(
        databases as never,
        rowRepository as never,
        activity as never,
        publisher as never,
      ).execute(
        new CreateDatabaseRowCommand(databaseId, parentRowId, ACTOR),
        received as never,
      ),
    move: (rowId: string, previous: string | null, next: string | null) =>
      new MoveDatabaseRowHandler(
        rowRepository as never,
        activity as never,
        publisher as never,
        databases as never,
      ).execute(new MoveDatabaseRowCommand(rowId, previous, next, ACTOR)),
    deleteOption: (
      propertyId: string,
      optionId: string,
      databaseId = DATABASE,
    ) =>
      new DeletePropertyOptionHandler(
        databases as never,
        rowRepository as never,
        activity as never,
        publisher as never,
        uow as never,
      ).execute(
        new DeletePropertyOptionCommand(
          databaseId,
          propertyId,
          optionId,
          ACTOR,
        ),
      ),
    sort: (
      sorts: DatabaseViewSort[],
      viewId = 'view-1',
      databaseId = DATABASE,
    ) =>
      new SetViewSortsHandler(
        views as never,
        databases as never,
        publisher as never,
        uow as never,
      ).execute(new SetViewSortsCommand(databaseId, viewId, sorts)),
  };
}

describe('CreateDatabaseRowHandler', () => {
  it('adds a child at the end with the first status by number', async () => {
    const s = setup();

    await s.create('row-1', DATABASE, context);

    const [row] = s.rowRepository.save.mock.calls[0];
    expect(s.rowRepository.save).toHaveBeenCalledWith(row, context);
    expect(row.getPosition()).toBe(4);
    expect(row.getParentRowId()).toBe('row-1');
    expect(
      row.getValues().map((value) => [value.getPropertyId(), value.getValue()]),
    ).toEqual([['status', 'todo']]);
    expect(s.activity.record).toHaveBeenCalledWith(
      {
        actorId: ACTOR,
        databaseId: DATABASE,
        action: 'DATABASE_ROW_CREATED',
        rowId: row.getId(),
      },
      context,
    );
    expect(s.publisher.publish).toHaveBeenCalledWith(
      s.database,
      { scope: 'rows', calendar: true },
      context,
    );
  });

  it('puts the first row of an empty database at position 1', async () => {
    const s = setup();
    s.rowRepository.findMaxPosition.mockResolvedValue(null);

    await s.create();

    expect(s.rowRepository.save.mock.calls[0][0].getPosition()).toBe(1);
  });

  it('adds nothing with a missing database or an invalid parent', async () => {
    const s = setup();

    await expect(s.create(null, 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    for (const parent of ['missing', 'other']) {
      await expect(s.create(parent)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }

    expect(s.rowRepository.save).not.toHaveBeenCalled();
    expect(s.activity.record).not.toHaveBeenCalled();
    expect(s.publisher.publish).not.toHaveBeenCalled();
  });
});

describe('MoveDatabaseRowHandler', () => {
  it('moves one row between its neighbours', async () => {
    const s = setup();

    await expect(s.move('row-3', 'row-1', 'row-2')).resolves.toEqual({
      id: 'row-3',
      position: 1.5,
    });

    expect(s.rowRepository.updatePositions).toHaveBeenCalledWith([
      { id: 'row-3', position: 1.5 },
    ]);
    expect(s.activity.record).toHaveBeenCalledWith({
      actorId: ACTOR,
      databaseId: DATABASE,
      action: 'DATABASE_ROW_MOVED',
      rowId: 'row-3',
    });
    expect(s.publisher.publish).toHaveBeenCalledWith(s.database, {
      scope: 'rows',
      calendar: true,
    });
  });

  it('renumbers every row when there is no space left', async () => {
    const s = setup();
    s.rows[1].moveTo(1);

    await expect(s.move('row-3', 'row-1', 'row-2')).resolves.toEqual({
      id: 'row-3',
      position: 2,
    });

    expect(s.rowRepository.updatePositions).toHaveBeenCalledWith([
      { id: 'row-1', position: 1 },
      { id: 'row-3', position: 2 },
      { id: 'row-2', position: 3 },
    ]);
    expect(s.publisher.publish).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['itself', 'row-1', null],
    ['a row of another database', null, 'other'],
    ['a missing row', 'missing', null],
  ])('does not move next to %s', async (_name, previous, next) => {
    const s = setup();

    await expect(s.move('row-1', previous, next)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(s.rowRepository.updatePositions).not.toHaveBeenCalled();
    expect(s.publisher.publish).not.toHaveBeenCalled();
  });

  it('cannot move a missing row', async () => {
    const s = setup();

    await expect(s.move('missing', null, null)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(s.rowRepository.updatePositions).not.toHaveBeenCalled();
  });
});

describe('DeletePropertyOptionHandler', () => {
  it('deletes an unused option and records who did it', async () => {
    const s = setup();

    await s.deleteOption('choice', 'one');

    expect(s.rowRepository.isPropertyOptionInUse).toHaveBeenCalledWith(
      'choice',
      'one',
      context,
    );
    expect(s.databases.deletePropertyOption).toHaveBeenCalledWith(
      'one',
      context,
    );
    expect(s.activity.record).toHaveBeenCalledWith(
      {
        actorId: ACTOR,
        databaseId: DATABASE,
        action: 'DATABASE_PROPERTY_UPDATED',
        propertyId: 'choice',
        optionId: 'one',
        kind: 'OPTION_DELETED',
      },
      context,
    );
  });

  it('keeps an option used by a row', async () => {
    const s = setup();
    s.rowRepository.isPropertyOptionInUse.mockResolvedValue(true);

    await expect(s.deleteOption('choice', 'one')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(s.databases.deletePropertyOption).not.toHaveBeenCalled();
    expect(s.activity.record).not.toHaveBeenCalled();
  });

  it.each([
    ['database', 'choice', 'one', 'missing'],
    ['property', 'missing', 'one', DATABASE],
    ['option', 'choice', 'missing', DATABASE],
    ['option of this property', 'choice', 'todo', DATABASE],
  ])(
    'deletes nothing for a missing %s',
    async (_name, propertyId, optionId, databaseId) => {
      const s = setup();

      await expect(
        s.deleteOption(propertyId, optionId, databaseId),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(s.databases.deletePropertyOption).not.toHaveBeenCalled();
    },
  );

  it('does not hide a database error or record a deletion', async () => {
    const s = setup();
    const error = new Error('database down');
    s.databases.deletePropertyOption.mockRejectedValue(error);

    await expect(s.deleteOption('choice', 'one')).rejects.toBe(error);
    expect(s.activity.record).not.toHaveBeenCalled();
  });
});

describe('SetViewSortsHandler', () => {
  const byTitle: DatabaseViewSort = { propertyId: 'title', direction: 'asc' };

  it('replaces the sorts in order and can clear them', async () => {
    const s = setup();
    const sorts: DatabaseViewSort[] = [
      { propertyId: 'status', direction: 'desc' },
      byTitle,
    ];

    await s.sort(sorts);
    expect(s.view.getSorts()).toEqual(sorts);
    expect(s.views.save).toHaveBeenCalledWith(s.view, context);

    await s.sort([]);
    expect(s.view.getSorts()).toEqual([]);
  });

  it.each([
    [
      'an unknown property',
      [{ propertyId: 'missing', direction: 'asc' }],
      NotFoundException,
    ],
    [
      'a property that cannot be sorted',
      [{ propertyId: 'people', direction: 'asc' }],
      BadRequestException,
    ],
    ['the same property twice', [byTitle, byTitle], BadRequestException],
    [
      'an invalid direction',
      [{ propertyId: 'title', direction: 'up' }],
      BadRequestException,
    ],
  ])('keeps the old sorts for %s', async (_name, sorts, error) => {
    const s = setup();
    s.view.setSorts([byTitle]);

    await expect(s.sort(sorts as DatabaseViewSort[])).rejects.toBeInstanceOf(
      error,
    );
    expect(s.view.getSorts()).toEqual([byTitle]);
    expect(s.views.save).not.toHaveBeenCalled();
  });

  it('needs an existing view that belongs to the database', async () => {
    const s = setup();

    await expect(s.sort([], 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(s.sort([], 'view-1', 'other-db')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    s.databases.findById.mockResolvedValue(null);
    await expect(s.sort([])).rejects.toBeInstanceOf(NotFoundException);
    expect(s.views.save).not.toHaveBeenCalled();
  });
});
