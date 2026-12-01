import { BadRequestException } from '@nestjs/common';
import { Database } from '../../domain/aggregates/database/database.aggregate';
import { DatabaseRow } from '../../domain/aggregates/row/database-row.aggregate';
import { DatabaseView } from '../../domain/aggregates/view/database-view.aggregate';
import { DatabaseViewType } from '../../domain/enums/database-view-type.enum';
import { PropertyType } from '../../domain/enums/property-type.enum';
import type {
  ProvisionDatabasePropertySnapshot,
  ProvisionDatabaseSnapshot,
} from '../ports/database-provisioning.port';
import { DatabaseProvisioningService } from './database-provisioning.service';

const context = { transaction: true };

function property(
  sourceId: string,
  type: PropertyType,
  optionIds: string[] = [],
): ProvisionDatabasePropertySnapshot {
  return {
    sourceId,
    name: sourceId,
    type,
    isDefault: false,
    isHideable: true,
    position: '1',
    options: optionIds.map((optionId, index) => ({
      sourceId: optionId,
      name: optionId,
      color: 'blue',
      position: String(index + 1),
    })),
  };
}

function snapshot(): ProvisionDatabaseSnapshot {
  return {
    sourceId: 'db',
    name: 'Tasks',
    properties: [
      property('title', PropertyType.TITLE),
      property('status', PropertyType.STATUS, ['todo', 'done']),
      property('tags', PropertyType.MULTI_SELECT, ['red', 'green']),
      property('choice', PropertyType.SELECT, ['one']),
    ],
    rows: [
      {
        sourceId: 'row-1',
        values: [
          { sourceId: 'v1', propertySourceId: 'title', value: 'First' },
          { sourceId: 'v2', propertySourceId: 'status', value: 'done' },
          { sourceId: 'v3', propertySourceId: 'tags', value: ['green', 'red'] },
          { sourceId: 'v4', propertySourceId: 'choice', value: null },
        ],
      },
      { sourceId: 'row-2', values: [] },
    ],
    views: [
      {
        sourceId: 'view-1',
        name: 'Board',
        type: DatabaseViewType.BOARD,
        position: '1',
        properties: [
          {
            sourceId: 'vp1',
            propertySourceId: 'status',
            position: '2',
            visible: false,
            width: 240,
          },
        ],
      },
    ],
  };
}

function setup() {
  const order: string[] = [];
  const databases = {
    save: jest.fn((value: Database, received: unknown) => {
      order.push('database');
      expect(received).toBe(context);
      return Promise.resolve(value);
    }),
  };
  const rows = {
    save: jest.fn((value: DatabaseRow, received: unknown) => {
      order.push('row');
      expect(received).toBe(context);
      return Promise.resolve(value);
    }),
  };
  const views = {
    save: jest.fn((value: DatabaseView, received: unknown) => {
      order.push('view');
      expect(received).toBe(context);
      return Promise.resolve(value);
    }),
  };
  const uow = {
    runInTransaction: jest.fn((work: (value: unknown) => Promise<unknown>) =>
      work(context),
    ),
  };
  const service = new DatabaseProvisioningService(
    databases as never,
    rows as never,
    views as never,
    uow as never,
  );
  const run = (
    items: ProvisionDatabaseSnapshot[],
    existingContext?: typeof context,
  ) =>
    service.provisionDatabases(
      { pageId: 'page-1', databases: items },
      existingContext as never,
    );
  return { order, databases, rows, views, uow, run };
}

describe('DatabaseProvisioningService', () => {
  it('copies the database with new ids and keeps every reference inside it', async () => {
    const s = setup();

    const ids = await s.run([snapshot()]);

    expect(s.order).toEqual(['database', 'row', 'row', 'view']);
    const [database] = s.databases.save.mock.calls[0];
    expect(database.getId()).toBe(ids.databaseIdMap.get('db'));
    expect(database.getId()).not.toBe('db');
    expect(database.getPageId()).toBe('page-1');
    expect(database.getName()).toBe('Tasks');
    expect(database.getProperties().map((item) => item.getId())).toEqual(
      ['title', 'status', 'tags', 'choice'].map((id) =>
        ids.propertyIdMap.get(id),
      ),
    );
    expect(
      database
        .getProperties()[1]
        .getOptions()
        .map((option) => [option.getId(), option.getName()]),
    ).toEqual([
      [ids.optionIdMap.get('todo'), 'todo'],
      [ids.optionIdMap.get('done'), 'done'],
    ]);

    const [[firstRow], [secondRow]] = s.rows.save.mock.calls;
    expect(firstRow.getId()).toBe(ids.rowIdMap.get('row-1'));
    expect(firstRow.getDatabaseId()).toBe(database.getId());
    expect([firstRow.getPosition(), secondRow.getPosition()]).toEqual([1, 2]);
    expect(
      firstRow
        .getValues()
        .map((value) => [
          value.getRowId(),
          value.getPropertyId(),
          value.getValue(),
        ]),
    ).toEqual(
      [
        ['title', 'First'],
        ['status', ids.optionIdMap.get('done')],
        ['tags', [ids.optionIdMap.get('green'), ids.optionIdMap.get('red')]],
        ['choice', null],
      ].map(([propertyId, value]) => [
        firstRow.getId(),
        ids.propertyIdMap.get(propertyId as string),
        value,
      ]),
    );

    const [view] = s.views.save.mock.calls[0];
    expect(view.getId()).toBe(ids.viewIdMap.get('view-1'));
    expect(view.getDatabaseId()).toBe(database.getId());
    expect(view.getType()).toBe(DatabaseViewType.BOARD);
    const [viewProperty] = view.getProperties();
    expect(viewProperty.getPropertyId()).toBe(ids.propertyIdMap.get('status'));
    expect(viewProperty.isVisible()).toBe(false);
    expect(viewProperty.getWidth()).toBe(240);
  });

  it('gives two copies of the same template different ids', async () => {
    const s = setup();

    const first = await s.run([snapshot()]);
    const second = await s.run([snapshot()]);

    for (const key of Object.keys(first) as (keyof typeof first)[]) {
      const firstIds = new Set(first[key].values());
      expect(firstIds.size).toBeGreaterThan(0);
      for (const id of second[key].values()) {
        expect(firstIds.has(id)).toBe(false);
      }
    }
  });

  it('uses the caller transaction and does nothing for an empty list', async () => {
    const s = setup();

    await s.run([snapshot()], context);
    expect(s.databases.save).toHaveBeenCalledTimes(1);
    expect(s.uow.runInTransaction).not.toHaveBeenCalled();

    const result = await s.run([]);
    expect(result.databaseIdMap.size).toBe(0);
    expect(s.uow.runInTransaction).not.toHaveBeenCalled();
    expect(s.databases.save).toHaveBeenCalledTimes(1);
  });

  type Change = (value: ProvisionDatabaseSnapshot) => void;
  const invalid: [string, string, Change][] = [
    [
      'a value of an unknown property',
      'Row value property source ID "missing"',
      (value) => {
        value.rows[0].values[0].propertySourceId = 'missing';
      },
    ],
    [
      'a view with an unknown property',
      'View property source ID "missing"',
      (value) => {
        value.views[0].properties[0].propertySourceId = 'missing';
      },
    ],
    [
      'a status that is not an option id',
      'STATUS property requires a source option ID',
      (value) => {
        value.rows[0].values[1].value = 1;
      },
    ],
    [
      'an option of another property',
      'Option source ID "red" does not belong to property "status"',
      (value) => {
        value.rows[0].values[1].value = 'red';
      },
    ],
    [
      'tags that are not a list',
      'MULTI_SELECT property requires source option IDs',
      (value) => {
        value.rows[0].values[2].value = 'red';
      },
    ],
    [
      'an unknown tag',
      'Option source ID "missing" does not belong to property "tags"',
      (value) => {
        value.rows[0].values[2].value = ['red', 'missing'];
      },
    ],
    [
      'a repeated property id',
      'Duplicate property source ID: title',
      (value) => {
        value.properties[1].sourceId = 'title';
      },
    ],
    [
      'a repeated option id',
      'Duplicate option source ID: red',
      (value) => {
        value.properties[3].options[0].sourceId = 'red';
      },
    ],
    [
      'a repeated row id',
      'Duplicate row source ID: row-1',
      (value) => {
        value.rows[1].sourceId = 'row-1';
      },
    ],
    [
      'a repeated view id',
      'Duplicate view source ID: view-1',
      (value) => {
        value.views.push({ ...value.views[0] });
      },
    ],
  ];

  it.each(invalid)('saves nothing for %s', async (_name, message, change) => {
    const s = setup();
    const changed = snapshot();
    change(changed);
    const validFirst: ProvisionDatabaseSnapshot = {
      sourceId: 'empty-db',
      name: 'Empty',
      properties: [],
      rows: [],
      views: [],
    };

    const error: unknown = await s
      .run([validFirst, changed])
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as Error).message).toContain(message);
    expect(s.order).toEqual([]);
  });

  it('rejects the same database twice', async () => {
    const s = setup();

    await expect(s.run([snapshot(), snapshot()])).rejects.toThrow(
      'Duplicate database source ID: db',
    );
    expect(s.order).toEqual([]);
  });
});
