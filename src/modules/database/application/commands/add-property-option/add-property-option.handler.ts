import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';

import { DATABASE_TYPES } from '../../../database.types';
import { PropertyOption } from '../../../domain/aggregates/database/property-option.entity';
import { DuplicatePropertyOptionNameException } from '../../../domain/exceptions/duplicate-property-option-name.exception';
import { type DatabaseRepository } from '../../../domain/repositories/database.repository';

import { AddPropertyOptionCommand } from './add-property-option.command';
import type { DatabaseActivityRecorder } from '../../ports/database-activity-recorder.port';

import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

@Injectable()
export class AddPropertyOptionHandler {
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

  async execute(command: AddPropertyOptionCommand): Promise<PropertyOption> {
    return this.uow.runInTransaction(async (context) => {
      await this.databaseRepository.lockForUpdate(command.databaseId, context);

      const database = await this.databaseRepository.findById(
        command.databaseId,
        context,
      );

      if (!database) {
        throw new NotFoundException('Database not found');
      }

      const property = database
        .getProperties()
        .find((item) => item.getId() === command.propertyId);

      if (!property) {
        throw new NotFoundException('Property not found');
      }

      const option = new PropertyOption(
        randomUUID(),
        command.name,
        command.color,
        String(property.getOptions().length),
      );

      try {
        property.addOption(option);
      } catch (error) {
        if (error instanceof DuplicatePropertyOptionNameException) {
          throw new ConflictException(error.message);
        }

        throw error;
      }

      await this.databaseRepository.save(database, context);
      await this.activityRecorder.record(
        {
          actorId: command.actorId,
          databaseId: database.getId(),
          action: 'DATABASE_PROPERTY_UPDATED',
          propertyId: property.getId(),
          optionId: option.getId(),
          kind: 'OPTION_ADDED',
        },
        context,
      );

      this.rowChangePublisher.publish(database, { scope: 'schema' }, context);

      return option;
    });
  }
}
