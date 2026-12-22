import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DATABASE_TYPES } from '../../../database.types';
import { type DatabaseRepository } from '../../../domain/repositories/database.repository';
import { RenameDatabaseCommand } from './rename-database.command';
import type { DatabaseActivityRecorder } from '../../ports/database-activity-recorder.port';

import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

@Injectable()
export class RenameDatabaseHandler {
  constructor(
    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databaseRepository: DatabaseRepository,
    @Inject(DATABASE_TYPES.ports.DatabaseActivityRecorder)
    private readonly activityRecorder: DatabaseActivityRecorder,
    @Inject(DATABASE_TYPES.ports.DatabaseRowChangePublisher)
    private readonly rowChangePublisher: DatabaseRowChangePublisher,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
  ) {}

  async execute(
    command: RenameDatabaseCommand,
  ): Promise<{ id: string; name: string }> {
    return this.uow.runInTransaction(async (context) => {
      await this.databaseRepository.lockForUpdate(command.databaseId, context);

      const name = command.name.trim();

      if (!name) {
        throw new BadRequestException('Database name is required');
      }

      const database = await this.databaseRepository.findById(
        command.databaseId,
        context,
      );

      if (!database) {
        throw new NotFoundException('Database not found');
      }

      if (database.getName() !== name) {
        database.rename(name);
        await this.databaseRepository.save(database, context);
        await this.activityRecorder.record(
          {
            actorId: command.actorId,
            databaseId: database.getId(),
            action: 'DATABASE_RENAMED',
            field: 'name',
          },
          context,
        );
        this.rowChangePublisher.publish(database, { scope: 'schema' }, context);
      }

      return { id: database.getId(), name: database.getName() };
    });
  }
}
