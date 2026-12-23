import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DATABASE_TYPES } from '../../../database.types';

import { DatabaseViewPropertyNotFoundException } from '../../../domain/exceptions/database-view-property-not-found.exception';

import { type DatabaseViewRepository } from '../../../domain/repositories/database-view.repository';
import { type DatabaseRepository } from '../../../domain/repositories/database.repository';

import { DatabaseViewDetailDto } from '../../dto/database-view-detail.dto';
import { loadViewForUpdate } from '../../services/load-view-for-update';

import { SetViewPropertyVisibilityCommand } from './set-view-property-visibility.command';

import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

@Injectable()
export class SetViewPropertyVisibilityHandler {
  constructor(
    @Inject(DATABASE_TYPES.repositories.DatabaseViewRepository)
    private readonly databaseViewRepository: DatabaseViewRepository,

    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databaseRepository: DatabaseRepository,
    @Inject(DATABASE_TYPES.ports.DatabaseRowChangePublisher)
    private readonly rowChangePublisher: DatabaseRowChangePublisher,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
  ) {}

  async execute(
    command: SetViewPropertyVisibilityCommand,
  ): Promise<DatabaseViewDetailDto> {
    return this.uow.runInTransaction(async (context) => {
      const { view, database } = await loadViewForUpdate(
        this.databaseRepository,
        this.databaseViewRepository,
        command,
        context,
      );

      const property = database
        .getProperties()
        .find((item) => item.getId() === command.propertyId);

      if (!property) {
        throw new NotFoundException('Database property not found');
      }

      // Chỉ chặn thao tác HIDE.
      // Vẫn cho phép visible=true để khôi phục dữ liệu cũ.
      if (!command.visible && !property.getIsHideable()) {
        throw new BadRequestException('This property cannot be hidden');
      }

      try {
        view.setPropertyVisibility(command.propertyId, command.visible);
      } catch (error) {
        if (error instanceof DatabaseViewPropertyNotFoundException) {
          throw new NotFoundException(error.message);
        }

        throw error;
      }

      await this.databaseViewRepository.save(view, context);
      this.rowChangePublisher.publish(database, { scope: 'views' }, context);

      return DatabaseViewDetailDto.fromDomain(view);
    });
  }
}
