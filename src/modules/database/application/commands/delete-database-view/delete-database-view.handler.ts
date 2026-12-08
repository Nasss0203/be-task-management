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

@Injectable()
export class DeleteDatabaseViewHandler {
  constructor(
    @Inject(DATABASE_TYPES.repositories.DatabaseViewRepository)
    private readonly databaseViewRepository: DatabaseViewRepository,
    @Inject(DATABASE_TYPES.ports.DatabaseRowChangePublisher)
    private readonly rowChangePublisher: DatabaseRowChangePublisher,
    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databaseRepository: DatabaseRepository,
  ) {}

  async execute(command: DeleteDatabaseViewCommand): Promise<void> {
    const view = await this.databaseViewRepository.findById(command.viewId);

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
    );

    if (views.length <= 1) {
      throw new BadRequestException('Database must have at least one view');
    }

    const database = await this.databaseRepository.findById(command.databaseId);
    if (!database) {
      throw new NotFoundException('Database not found');
    }

    await this.databaseViewRepository.delete(command.viewId);
    this.rowChangePublisher.publish(database, { scope: 'views' });
  }
}
