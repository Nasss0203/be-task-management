import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';

import { DATABASE_TYPES } from '../../../database.types';
import { DatabaseView } from '../../../domain/aggregates/view/database-view.aggregate';
import { type DatabaseViewRepository } from '../../../domain/repositories/database-view.repository';
import { DatabaseViewDto } from '../../dto/database-view.dto';
import { DuplicateDatabaseViewCommand } from './duplicate-database-view.command';

import type { DatabaseRepository } from '../../../domain/repositories/database.repository';
import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

const MAX_VIEW_NAME_LENGTH = 255;
const COPY_SUFFIX = ' (copy)';

@Injectable()
export class DuplicateDatabaseViewHandler {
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

  async execute(
    command: DuplicateDatabaseViewCommand,
  ): Promise<DatabaseViewDto> {
    return this.uow.runInTransaction(async (context) => {
      await this.databaseRepository.lockForUpdate(command.databaseId, context);

      const source = await this.databaseViewRepository.findById(
        command.viewId,
        context,
      );

      if (!source || source.getDatabaseId() !== command.databaseId) {
        throw new NotFoundException('Database view not found');
      }

      const views = await this.databaseViewRepository.findByDatabaseId(
        command.databaseId,
        context,
      );

      const copy = DatabaseView.create({
        id: randomUUID(),
        databaseId: command.databaseId,
        name: copyName(source.getName()),
        type: source.getType(),
        position: String(views.length),
      });

      source.getProperties().forEach((property) => {
        copy.addProperty({
          id: randomUUID(),
          propertyId: property.getPropertyId(),
          position: property.getPosition(),
          visible: property.isVisible(),
          width: property.getWidth(),
        });
      });
      copy.setSorts(source.getSorts());
      copy.setFilters(source.getFilters());
      copy.setGroupBy(source.getGroupBy());

      const database = await this.databaseRepository.findById(
        command.databaseId,
        context,
      );
      if (!database) {
        throw new NotFoundException('Database not found');
      }

      await this.databaseViewRepository.save(copy, context);
      this.rowChangePublisher.publish(database, { scope: 'views' }, context);

      return DatabaseViewDto.fromDomain(copy);
    });
  }
}

function copyName(name: string): string {
  return name.slice(0, MAX_VIEW_NAME_LENGTH - COPY_SUFFIX.length) + COPY_SUFFIX;
}
