import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DATABASE_TYPES } from '../../../database.types';

import type { DatabaseViewRepository } from '../../../domain/repositories/database-view.repository';

import { DatabaseViewDto } from '../../dto/database-view.dto';

import { RenameDatabaseViewCommand } from './rename-database-view.command';

import type { DatabaseRepository } from '../../../domain/repositories/database.repository';
import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

@Injectable()
export class RenameDatabaseViewHandler {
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

  async execute(command: RenameDatabaseViewCommand): Promise<DatabaseViewDto> {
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

      view.rename(command.name);

      const database = await this.databaseRepository.findById(
        command.databaseId,
        context,
      );
      if (!database) {
        throw new NotFoundException('Database not found');
      }

      await this.databaseViewRepository.save(view, context);
      this.rowChangePublisher.publish(database, { scope: 'views' }, context);

      return DatabaseViewDto.fromDomain(view);
    });
  }
}
