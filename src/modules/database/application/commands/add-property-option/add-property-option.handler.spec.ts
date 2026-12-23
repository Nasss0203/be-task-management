import { ConflictException, NotFoundException } from '@nestjs/common';

import { DatabaseProperty } from '../../../domain/aggregates/database/database-property.entity';
import { Database } from '../../../domain/aggregates/database/database.aggregate';
import { PropertyOption } from '../../../domain/aggregates/database/property-option.entity';
import { PropertyType } from '../../../domain/enums/property-type.enum';
import { AddPropertyOptionCommand } from './add-property-option.command';
import { AddPropertyOptionHandler } from './add-property-option.handler';

describe('AddPropertyOptionHandler', () => {
  let database: Database | null;
  const databaseRepository = {
    lockForUpdate: jest.fn(),
    findById: jest.fn(() => Promise.resolve(database)),
    save: jest.fn(() => Promise.resolve()),
  };
  const recorder = { record: jest.fn(() => Promise.resolve()) };
  const publisher = { publish: jest.fn() };
  const uow = {
    runInTransaction: (work: (context: unknown) => unknown) => work('tx'),
  };
  const handler = new AddPropertyOptionHandler(
    databaseRepository as never,
    recorder as never,
    publisher as never,
    uow as never,
  );

  const add = (name: string, propertyId = 'stage') =>
    handler.execute(
      new AddPropertyOptionCommand('db', propertyId, name, null, 'user'),
    );

  const expectNothingChanged = () => {
    expect(databaseRepository.save).not.toHaveBeenCalled();
    expect(recorder.record).not.toHaveBeenCalled();
    expect(publisher.publish).not.toHaveBeenCalled();
  };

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
    database.addProperty(
      new DatabaseProperty(
        'stage',
        'db',
        'Stage',
        PropertyType.SELECT,
        false,
        true,
        '1',
        [new PropertyOption('todo', 'Todo', null, '0')],
      ),
    );
  });

  it('adds an option after the existing ones', async () => {
    const option = await add('Doing');

    expect(option.getName()).toBe('Doing');
    expect(option.getPosition()).toBe('1');
    expect(databaseRepository.save).toHaveBeenCalledTimes(1);
    expect(recorder.record).toHaveBeenCalledTimes(1);
    expect(publisher.publish).toHaveBeenCalledTimes(1);
  });

  it('answers 409 for a name that differs only in case and outer spaces', async () => {
    await expect(add(' todo ')).rejects.toThrow(ConflictException);
    expectNothingChanged();
  });

  it('answers 404 for an unknown property', async () => {
    await expect(add('Doing', 'missing')).rejects.toThrow(NotFoundException);
    expectNothingChanged();
  });

  it('answers 404 for an unknown database', async () => {
    database = null;

    await expect(add('Doing')).rejects.toThrow(NotFoundException);
    expectNothingChanged();
  });
});
