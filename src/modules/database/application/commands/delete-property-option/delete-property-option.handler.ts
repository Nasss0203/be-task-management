import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DATABASE_TYPES } from '../../../database.types';

import { DatabasePropertyNotFoundException } from '../../../domain/exceptions/database-property-not-found.exception';
import { PropertyOptionInUseException } from '../../../domain/exceptions/property-option-in-use.exception';
import { PropertyOptionNotFoundException } from '../../../domain/exceptions/property-option-not-found.exception';

import { type DatabaseRowRepository } from '../../../domain/repositories/database-row.repository';
import { type DatabaseRepository } from '../../../domain/repositories/database.repository';

import { DeletePropertyOptionCommand } from './delete-property-option.command';
import type { DatabaseActivityRecorder } from '../../ports/database-activity-recorder.port';

import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

@Injectable()
export class DeletePropertyOptionHandler {
  constructor(
    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databaseRepository: DatabaseRepository,

    @Inject(DATABASE_TYPES.repositories.DatabaseRowRepository)
    private readonly databaseRowRepository: DatabaseRowRepository,
    @Inject(DATABASE_TYPES.ports.DatabaseActivityRecorder)
    private readonly activityRecorder: DatabaseActivityRecorder,
    @Inject(DATABASE_TYPES.ports.DatabaseRowChangePublisher)
    private readonly rowChangePublisher: DatabaseRowChangePublisher,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: DeletePropertyOptionCommand): Promise<void> {
    return this.uow.runInTransaction(async (context) => {
      await this.databaseRepository.lockForUpdate(command.databaseId, context);

      const database = await this.databaseRepository.findById(
        command.databaseId,
        context,
      );

      if (!database) {
        throw new NotFoundException('Database not found');
      }

      try {
        // Chỉ đọc để xác minh Property/Option tồn tại.
        const property = database
          .getProperties()
          .find((item) => item.getId() === command.propertyId);

        if (!property) {
          throw new DatabasePropertyNotFoundException();
        }

        const option = property
          .getOptions()
          .find((item) => item.getId() === command.optionId);

        if (!option) {
          throw new PropertyOptionNotFoundException();
        }

        const isInUse = await this.databaseRowRepository.isPropertyOptionInUse(
          command.propertyId,
          command.optionId,
          context,
        );

        if (isInUse) {
          throw new PropertyOptionInUseException();
        }

        database.removePropertyOption(command.propertyId, command.optionId);

        await this.databaseRepository.deletePropertyOption(
          command.optionId,
          context,
        );
        await this.activityRecorder.record(
          {
            actorId: command.actorId,
            databaseId: database.getId(),
            action: 'DATABASE_PROPERTY_UPDATED',
            propertyId: command.propertyId,
            optionId: command.optionId,
            kind: 'OPTION_DELETED',
          },
          context,
        );
        this.rowChangePublisher.publish(database, { scope: 'schema' }, context);
      } catch (error) {
        if (error instanceof DatabasePropertyNotFoundException) {
          throw new NotFoundException(error.message);
        }

        if (error instanceof PropertyOptionNotFoundException) {
          throw new NotFoundException(error.message);
        }

        if (error instanceof PropertyOptionInUseException) {
          throw new ConflictException(error.message);
        }

        throw error;
      }
    });
  }
}
