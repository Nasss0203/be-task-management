import { EventEmitter2 } from '@nestjs/event-emitter';
import { TypeOrmUnitOfWork } from 'src/common/helper/unit-work.typeorm';

import { DATABASE_ROWS_CHANGED_EVENT } from '../../application/ports/database-row-change-publisher.port';
import { EventEmitterDatabaseRowChangePublisher } from './event-emitter-database-row-change.publisher';

const database = (id: string) => ({ getId: () => id, getPageId: () => 'page' });

function setup() {
  const unitOfWork = new TypeOrmUnitOfWork({
    transaction: (run: (manager: object) => Promise<unknown>) => run({}),
  } as never);
  const realtime = {
    publish: jest.fn(),
    evict: jest.fn(),
    revalidateUser: jest.fn(),
    revalidateRoom: jest.fn(),
  };
  const eventEmitter = new EventEmitter2();
  const calendar = jest.fn();
  eventEmitter.on(DATABASE_ROWS_CHANGED_EVENT, calendar);
  const publisher = new EventEmitterDatabaseRowChangePublisher(
    eventEmitter,
    realtime,
    unitOfWork,
  );

  return { unitOfWork, realtime, calendar, publisher };
}

describe('EventEmitterDatabaseRowChangePublisher', () => {
  it('emits once per affected database after the outer transaction commits', async () => {
    const { unitOfWork, realtime, calendar, publisher } = setup();

    await unitOfWork.runInTransaction(async (context) => {
      publisher.publish(
        database('db'),
        { scope: 'rows', calendar: true },
        context,
      );
      await unitOfWork.runInTransaction((innerContext) => {
        publisher.publish(database('db'), { scope: 'schema' }, innerContext);
        publisher.publish(
          database('db'),
          { scope: 'rows', calendar: true },
          innerContext,
        );
        publisher.publish(database('other'), { scope: 'views' }, innerContext);
        return Promise.resolve();
      });
      expect(realtime.publish).not.toHaveBeenCalled();
      expect(calendar).not.toHaveBeenCalled();
    });

    expect(realtime.publish.mock.calls).toEqual([
      [
        'page:page',
        {
          type: 'database.changed',
          payload: { databaseId: 'db', scope: 'schema' },
        },
      ],
      [
        'page:page',
        {
          type: 'database.changed',
          payload: { databaseId: 'other', scope: 'views' },
        },
      ],
    ]);
    expect(calendar.mock.calls).toEqual([[{ databaseId: 'db' }]]);
  });

  it('drops both events on rollback and accepts a retry', async () => {
    const { unitOfWork, realtime, calendar, publisher } = setup();
    const target = database('db');

    await expect(
      unitOfWork.runInTransaction((context) => {
        publisher.publish(target, { scope: 'rows', calendar: true }, context);
        return Promise.reject(new Error('rollback'));
      }),
    ).rejects.toThrow('rollback');
    expect(realtime.publish).not.toHaveBeenCalled();
    expect(calendar).not.toHaveBeenCalled();

    await unitOfWork.runInTransaction((context) => {
      publisher.publish(target, { scope: 'rows', calendar: true }, context);
      return Promise.resolve();
    });
    expect(realtime.publish).toHaveBeenCalledTimes(1);
    expect(calendar).toHaveBeenCalledTimes(1);
  });

  it('publishes immediately outside a transaction', () => {
    const { realtime, calendar, publisher } = setup();

    publisher.publish(database('db'), { scope: 'rows', calendar: true });

    expect(realtime.publish).toHaveBeenCalledWith('page:page', {
      type: 'database.changed',
      payload: { databaseId: 'db', scope: 'rows' },
    });
    expect(calendar).toHaveBeenCalledWith({ databaseId: 'db' });
  });
});
