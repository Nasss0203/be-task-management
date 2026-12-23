import { BadRequestException, ConflictException } from '@nestjs/common';

import { Database } from '../../../domain/aggregates/database/database.aggregate';
import { DatabaseRow } from '../../../domain/aggregates/row/database-row.aggregate';
import { PropertyType } from '../../../domain/enums/property-type.enum';
import { AddPropertyCommand } from './add-property.command';
import { AddPropertyHandler } from './add-property.handler';

describe('AddPropertyHandler', () => {
  let database: Database;
  const databaseRepository = {
    lockForUpdate: jest.fn(),
    findById: jest.fn(() => Promise.resolve(database)),
    save: jest.fn(() => Promise.resolve()),
  };
  const viewRepository = {
    findByDatabaseId: jest.fn(() => Promise.resolve([])),
    save: jest.fn(() => Promise.resolve()),
  };
  const rowRepository = {
    findByDatabaseId: jest.fn(() =>
      Promise.resolve([DatabaseRow.create({ id: 'row', databaseId: 'db' })]),
    ),
    saveValue: jest.fn(() => Promise.resolve()),
  };
  const recorder = { record: jest.fn(() => Promise.resolve()) };
  const publisher = { publish: jest.fn() };
  const uow = {
    runInTransaction: (work: (context: unknown) => unknown) => work('tx'),
  };
  const handler = new AddPropertyHandler(
    databaseRepository as never,
    viewRepository as never,
    rowRepository as never,
    recorder as never,
    publisher as never,
    uow as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    database = Database.create({
      id: 'db',
      pageId: 'page',
      name: 'Tasks',
      titlePropertyId: 'title',
      assigneePropertyId: 'assignee',
      dueDatePropertyId: 'due',
      titleOnly: true,
    });
  });

  it('announces the row change after giving existing rows the default status', async () => {
    await handler.execute(
      new AddPropertyCommand('db', 'Status', PropertyType.STATUS),
    );

    expect(rowRepository.saveValue).toHaveBeenCalledTimes(1);
    expect(publisher.publish).toHaveBeenCalledWith(
      database,
      { scope: 'schema', calendar: true },
      'tx',
    );
  });

  it('announces a schema change for a property that leaves rows empty', async () => {
    await handler.execute(
      new AddPropertyCommand('db', 'Notes', PropertyType.TEXT),
    );

    expect(rowRepository.saveValue).not.toHaveBeenCalled();
    expect(publisher.publish).toHaveBeenCalledWith(
      database,
      { scope: 'schema', calendar: false },
      'tx',
    );
  });

  describe('rejected names', () => {
    const expectNothingChanged = () => {
      expect(databaseRepository.save).not.toHaveBeenCalled();
      expect(recorder.record).not.toHaveBeenCalled();
      expect(publisher.publish).not.toHaveBeenCalled();
    };

    it('answers 409 for a name that differs only in case and outer spaces', async () => {
      await handler.execute(
        new AddPropertyCommand('db', 'Notes', PropertyType.TEXT),
      );
      jest.clearAllMocks();

      await expect(
        handler.execute(
          new AddPropertyCommand('db', ' notes ', PropertyType.NUMBER),
        ),
      ).rejects.toThrow(ConflictException);
      expectNothingChanged();
    });

    it.each([
      ['blank', '   '],
      ['longer than 255 characters', 'a'.repeat(256)],
    ])('answers 400 for a name that is %s', async (_case, name) => {
      await expect(
        handler.execute(new AddPropertyCommand('db', name, PropertyType.TEXT)),
      ).rejects.toThrow(BadRequestException);
      expectNothingChanged();
    });
  });

  it('passes other failures on unchanged', async () => {
    const failure = new Error('connection lost');
    databaseRepository.save.mockRejectedValueOnce(failure);

    await expect(
      handler.execute(new AddPropertyCommand('db', 'Notes', PropertyType.TEXT)),
    ).rejects.toBe(failure);
  });
});
