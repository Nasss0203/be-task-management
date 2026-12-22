import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DATABASE_TYPES } from '../../../database.types';
import { DatabasePropertyNotFoundException } from '../../../domain/exceptions/database-property-not-found.exception';
import { DuplicatePropertyNameException } from '../../../domain/exceptions/duplicate-property-name.exception';
import { InvalidPropertyNameException } from '../../../domain/exceptions/invalid-property-name.exception';
import { type DatabaseRepository } from '../../../domain/repositories/database.repository';
import { DatabasePropertyDto } from '../../dto/database-property.dto';
import { RenamePropertyCommand } from './rename-property.command';
import type { DatabaseActivityRecorder } from '../../ports/database-activity-recorder.port';
import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

@Injectable()
export class RenamePropertyHandler {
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

  async execute(command: RenamePropertyCommand): Promise<DatabasePropertyDto> {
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
        const previousName = database
          .getProperties()
          .find((item) => item.getId() === command.propertyId)
          ?.getName();
        const property = database.renameProperty(
          command.propertyId,
          command.name,
        );

        await this.databaseRepository.save(database, context);
        if (previousName !== property.getName()) {
          await this.activityRecorder.record(
            {
              actorId: command.actorId,
              databaseId: database.getId(),
              action: 'DATABASE_PROPERTY_UPDATED',
              propertyId: property.getId(),
              field: 'name',
            },
            context,
          );
          this.rowChangePublisher.publish(
            database,
            { scope: 'schema', calendar: true },
            context,
          );
        }

        return {
          id: property.getId(),
          databaseId: property.getDatabaseId(),
          name: property.getName(),
          type: property.getType(),
          isDefault: property.getIsDefault(),
          isHideable: property.getIsHideable(),
          position: property.getPosition(),

          options: property.getOptions().map((option) => ({
            id: option.getId(),
            name: option.getName(),
            color: option.getColor(),
            position: option.getPosition(),
          })),
        };
      } catch (error) {
        if (error instanceof DatabasePropertyNotFoundException) {
          throw new NotFoundException(error.message);
        }

        if (error instanceof DuplicatePropertyNameException) {
          throw new ConflictException(error.message);
        }

        if (error instanceof InvalidPropertyNameException) {
          throw new BadRequestException(error.message);
        }

        throw error;
      }
    });
  }
}
