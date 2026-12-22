import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DATABASE_TYPES } from 'src/modules/database/database.types';
import { DatabasePropertyNotFoundException } from 'src/modules/database/domain/exceptions/database-property-not-found.exception';
import { DuplicatePropertyOptionNameException } from 'src/modules/database/domain/exceptions/duplicate-property-option-name.exception';
import { PropertyOptionNotFoundException } from 'src/modules/database/domain/exceptions/property-option-not-found.exception';
import { type DatabaseRepository } from 'src/modules/database/domain/repositories/database.repository';
import { PropertyOptionDto } from '../../dto/database-property.dto';
import { UpdatePropertyOptionCommand } from './update-property-option.command';
import type { DatabaseActivityRecorder } from '../../ports/database-activity-recorder.port';
import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

@Injectable()
export class UpdatePropertyOptionHandler {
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
    command: UpdatePropertyOptionCommand,
  ): Promise<PropertyOptionDto> {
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
        const previous = database
          .getProperties()
          .find((item) => item.getId() === command.propertyId)
          ?.getOptions()
          .find((item) => item.getId() === command.optionId);
        const previousName = previous?.getName();
        const previousColor = previous?.getColor();
        const option = database.updatePropertyOption(
          command.propertyId,
          command.optionId,
          command.name,
          command.color,
        );

        await this.databaseRepository.save(database, context);
        const renamed = previousName !== option.getName();
        if (renamed || previousColor !== option.getColor()) {
          await this.activityRecorder.record(
            {
              actorId: command.actorId,
              databaseId: database.getId(),
              action: 'DATABASE_PROPERTY_UPDATED',
              propertyId: command.propertyId,
              optionId: option.getId(),
              kind: 'OPTION_UPDATED',
            },
            context,
          );
          this.rowChangePublisher.publish(
            database,
            {
              scope: 'schema',
              calendar: renamed,
            },
            context,
          );
        }

        return {
          id: option.getId(),
          name: option.getName(),
          color: option.getColor(),
          position: option.getPosition(),
        };
      } catch (error) {
        if (error instanceof DatabasePropertyNotFoundException) {
          throw new NotFoundException(error.message);
        }

        if (error instanceof PropertyOptionNotFoundException) {
          throw new NotFoundException(error.message);
        }

        if (error instanceof DuplicatePropertyOptionNameException) {
          throw new ConflictException(error.message);
        }

        throw error;
      }
    });
  }
}
