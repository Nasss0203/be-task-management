import type { DataSource, EntityManager } from 'typeorm';

import {
  activeTransactionManager,
  TypeOrmUnitOfWork,
} from './unit-work.typeorm';

describe('TypeOrmUnitOfWork', () => {
  let manager: EntityManager;

  let dataSource: {
    transaction: jest.Mock;
  };

  let unitOfWork: TypeOrmUnitOfWork;

  beforeEach(() => {
    manager = {
      query: jest.fn(),
    } as unknown as EntityManager;

    dataSource = {
      transaction: jest.fn(
        async <T>(
          callback: (manager: EntityManager) => Promise<T>,
        ): Promise<T> => callback(manager),
      ),
    };

    unitOfWork = new TypeOrmUnitOfWork(dataSource as unknown as DataSource);
  });

  it('runs the callback inside a TypeORM transaction', async () => {
    const result = await unitOfWork.runInTransaction(async (context) => {
      expect(context).toBe(manager);

      return 'done';
    });

    expect(result).toBe('done');

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
  });

  it('reuses the active transaction context for nested transactions', async () => {
    await unitOfWork.runInTransaction(async (outerContext) => {
      expect(outerContext).toBe(manager);

      await unitOfWork.runInTransaction(async (innerContext) => {
        expect(innerContext).toBe(manager);
        expect(innerContext).toBe(outerContext);
      });
    });

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
  });

  it('exposes the manager only while the transaction is open', async () => {
    let afterCommit: EntityManager | undefined = manager;

    expect(activeTransactionManager()).toBeUndefined();
    await unitOfWork.runInTransaction(() => {
      expect(activeTransactionManager()).toBe(manager);
      unitOfWork.afterCommit(() => {
        afterCommit = activeTransactionManager();
      });
      return Promise.resolve();
    });

    expect(afterCommit).toBeUndefined();
    expect(activeTransactionManager()).toBeUndefined();
  });

  it('propagates an error from the transaction callback', async () => {
    const error = new Error('Transaction operation failed');

    await expect(
      unitOfWork.runInTransaction(async (context) => {
        expect(context).toBe(manager);

        throw error;
      }),
    ).rejects.toBe(error);

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
  });

  it('propagates a nested transaction error through the outer transaction', async () => {
    const error = new Error('Nested operation failed');

    await expect(
      unitOfWork.runInTransaction(async (outerContext) => {
        expect(outerContext).toBe(manager);

        await unitOfWork.runInTransaction(async (innerContext) => {
          expect(innerContext).toBe(manager);

          throw error;
        });
      }),
    ).rejects.toBe(error);

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
  });

  describe('afterCommit', () => {
    it('runs callbacks once after the outermost transaction commits, in order', async () => {
      const calls: string[] = [];

      await unitOfWork.runInTransaction(async () => {
        unitOfWork.afterCommit(() => calls.push('outer'));

        await unitOfWork.runInTransaction(() => {
          unitOfWork.afterCommit(() => calls.push('inner'));
          return Promise.resolve();
        });

        calls.push('still in transaction');
      });

      expect(calls).toEqual(['still in transaction', 'outer', 'inner']);
    });

    it('drops callbacks when the transaction rolls back', async () => {
      const callback = jest.fn();

      await expect(
        unitOfWork.runInTransaction(() => {
          unitOfWork.afterCommit(callback);
          return Promise.reject(new Error('rollback'));
        }),
      ).rejects.toThrow('rollback');

      expect(callback).not.toHaveBeenCalled();
    });

    it('runs the callback at once outside a transaction', () => {
      const callback = jest.fn();

      unitOfWork.afterCommit(callback);

      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('keeps running other callbacks and returns the result when one throws', async () => {
      const second = jest.fn();

      const result = await unitOfWork.runInTransaction(() => {
        unitOfWork.afterCommit(() => {
          throw new Error('listener failed');
        });
        unitOfWork.afterCommit(second);

        return Promise.resolve('saved');
      });

      expect(result).toBe('saved');
      expect(second).toHaveBeenCalledTimes(1);
    });

    it('runs a callback registered after the transaction committed at once', async () => {
      let lateRegistration: Promise<void> | undefined;
      const late = jest.fn();

      await unitOfWork.runInTransaction(() => {
        lateRegistration = new Promise<void>((resolve) =>
          setImmediate(() => {
            unitOfWork.afterCommit(late);
            resolve();
          }),
        );
        return Promise.resolve();
      });
      await lateRegistration;

      expect(late).toHaveBeenCalledTimes(1);
    });

    it('drops a callback registered after the transaction rolled back', async () => {
      let lateRegistration: Promise<void> | undefined;
      const late = jest.fn();

      await expect(
        unitOfWork.runInTransaction(() => {
          lateRegistration = new Promise<void>((resolve) =>
            setImmediate(() => {
              unitOfWork.afterCommit(late);
              resolve();
            }),
          );
          return Promise.reject(new Error('rollback'));
        }),
      ).rejects.toThrow('rollback');
      await lateRegistration;

      expect(late).not.toHaveBeenCalled();
    });

    it('opens a new transaction when the stored one has already ended', async () => {
      let lateTransaction: Promise<void> | undefined;

      await unitOfWork.runInTransaction(() => {
        lateTransaction = new Promise<void>((resolve) =>
          setImmediate(() => {
            void unitOfWork
              .runInTransaction(() => Promise.resolve())
              .then(() => resolve());
          }),
        );
        return Promise.resolve();
      });
      await lateTransaction;

      expect(dataSource.transaction).toHaveBeenCalledTimes(2);
    });
  });
});
