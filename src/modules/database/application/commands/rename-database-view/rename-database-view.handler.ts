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

@Injectable()
export class RenameDatabaseViewHandler {
  constructor(
    @Inject(DATABASE_TYPES.repositories.DatabaseViewRepository)
    private readonly databaseViewRepository: DatabaseViewRepository,
    @Inject(DATABASE_TYPES.ports.DatabaseRowChangePublisher)
    private readonly rowChangePublisher: DatabaseRowChangePublisher,
    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databaseRepository: DatabaseRepository,
  ) {}

  async execute(command: RenameDatabaseViewCommand): Promise<DatabaseViewDto> {
    const view = await this.databaseViewRepository.findById(command.viewId);

    if (!view) {
      throw new NotFoundException('Database view not found');
    }

    if (view.getDatabaseId() !== command.databaseId) {
      throw new BadRequestException(
        'Database view does not belong to this database',
      );
    }

    view.rename(command.name);

    const database = await this.databaseRepository.findById(command.databaseId);
    if (!database) {
      throw new NotFoundException('Database not found');
    }

    await this.databaseViewRepository.save(view);
    this.rowChangePublisher.publish(database, { scope: 'views' });

    return DatabaseViewDto.fromDomain(view);
  }
}
