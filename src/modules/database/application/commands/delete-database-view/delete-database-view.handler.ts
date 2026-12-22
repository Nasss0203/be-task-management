import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DATABASE_TYPES } from '../../../database.types';

import type { DatabaseViewRepository } from '../../../domain/repositories/database-view.repository';

import { DeleteDatabaseViewCommand } from './delete-database-view.command';

import type { DatabaseRepository } from '../../../domain/repositories/database.repository';
import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

@Injectable()
export class DeleteDatabaseViewHandler {
  constructor(
    @Inject(DATABASE_TYPES.repositories.DatabaseViewRepository)
    private readonly databaseViewRepository: DatabaseViewRepository,
    @Inject(DATABASE_TYPES.ports.DatabaseRowChangePublisher)
    private readonly rowChangePublisher: DatabaseRowChangePublisher,
    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databaseRepository: DatabaseRepository,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: DeleteDatabaseViewCommand): Promise<void> {
    return this.uow.runInTransaction(async (context) => {
      await this.databaseRepository.lockForUpdate(command.databaseId, context);

      const view = await this.databaseViewRepository.findById(
        command.viewId,
        context,
      );

      if (!view) {
        throw new NotFoundException('Database view not found');
      }

      if (view.getDatabaseId() !== command.databaseId) {
        throw new BadRequestException(
          'Database view does not belong to this database',
        );
      }

      const views = await this.databaseViewRepository.findByDatabaseId(
        command.databaseId,
        context,
      );

      if (views.length <= 1) {
        throw new BadRequestException('Database must have at least one view');
      }

      const database = await this.databaseRepository.findById(
        command.databaseId,
        context,
      );
      if (!database) {
        throw new NotFoundException('Database not found');
      }

      await this.databaseViewRepository.delete(command.viewId, context);
      this.rowChangePublisher.publish(database, { scope: 'views' }, context);
    });
  }
}
