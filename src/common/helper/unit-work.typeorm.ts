import { Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AsyncLocalStorage } from 'async_hooks';
import { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';

type TransactionScope = {
  manager: EntityManager;
  afterCommitCallbacks: Array<() => void>;
  state: 'open' | 'committed' | 'rolledBack';
};

const transactionAls = new AsyncLocalStorage<TransactionScope>();

export function activeTransactionManager(): EntityManager | undefined {
  const scope = transactionAls.getStore();
  return scope?.state === 'open' ? scope.manager : undefined;
}

@Injectable()
export class TypeOrmUnitOfWork implements UnitOfWork {
  private readonly logger = new Logger(TypeOrmUnitOfWork.name);

  constructor(private readonly dataSource: DataSource) {}

  async runInTransaction<T>(
    fn: (context: PersistenceContext) => Promise<T>,
  ): Promise<T> {
    const activeScope = transactionAls.getStore();

    if (activeScope?.state === 'open') {
      return fn(activeScope.manager as unknown);
    }

    let scope: TransactionScope | undefined;

    try {
      const result = await this.dataSource.transaction(
        async (manager: EntityManager) => {
          scope = { manager, afterCommitCallbacks: [], state: 'open' };
          return transactionAls.run(scope, () => fn(manager as unknown));
        },
      );

      if (scope) {
        scope.state = 'committed';
        scope.afterCommitCallbacks
          .splice(0)
          .forEach((callback) => this.runSafely(callback));
      }

      return result;
    } catch (error) {
      if (scope) {
        scope.state = 'rolledBack';
        scope.afterCommitCallbacks.length = 0;
      }

      throw error;
    }
  }

  afterCommit(callback: () => void): void {
    const activeScope = transactionAls.getStore();

    if (activeScope?.state === 'open') {
      activeScope.afterCommitCallbacks.push(callback);
      return;
    }

    if (activeScope?.state === 'rolledBack') {
      return;
    }

    this.runSafely(callback);
  }

  private runSafely(callback: () => void): void {
    try {
      callback();
    } catch (error) {
      this.logger.error(
        `afterCommit callback failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
