import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';

import { DATABASE_TYPES } from '../../../database.types';

import { RowValue } from '../../../domain/aggregates/row/row-value.entity';
import { type DatabaseRowRepository } from '../../../domain/repositories/database-row.repository';
import { type DatabaseRepository } from '../../../domain/repositories/database.repository';

import { SetRowValueCommand } from './set-row-value.command';
import { PersistenceContext } from 'src/shared/domain/persistence-context';
import type { DatabaseActivityRecorder } from '../../ports/database-activity-recorder.port';
import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';

@Injectable()
export class SetRowValueHandler {
  constructor(
    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databaseRepository: DatabaseRepository,

    @Inject(DATABASE_TYPES.repositories.DatabaseRowRepository)
    private readonly databaseRowRepository: DatabaseRowRepository,
    @Inject(DATABASE_TYPES.ports.DatabaseActivityRecorder)
    private readonly activityRecorder: DatabaseActivityRecorder,
    @Inject(DATABASE_TYPES.ports.DatabaseRowChangePublisher)
    private readonly rowChangePublisher: DatabaseRowChangePublisher,
  ) {}

  async execute(
    command: SetRowValueCommand,
    context?: PersistenceContext,
  ): Promise<RowValue> {
    const row = await this.databaseRowRepository.findById(
      command.rowId,
      context,
    );

    if (!row) {
      throw new NotFoundException('Database row not found');
    }

    const database = await this.databaseRepository.findById(
      row.getDatabaseId(),
      context,
    );

    if (!database) {
      throw new NotFoundException('Database not found');
    }

    const property = database
      .getProperties()
      .find((item) => item.getId() === command.propertyId);

    if (!property) {
      throw new NotFoundException('Database property not found');
    }

    const rowValue = new RowValue(
      randomUUID(),
      row.getId(),
      property.getId(),
      command.value,
    );

    try {
      const savedValue = await this.databaseRowRepository.saveValue(
        row.setValue(property, rowValue),
        context,
      );
      await this.activityRecorder.record(
        {
          actorId: command.actorId,
          databaseId: database.getId(),
          action: 'DATABASE_ROW_UPDATED',
          rowId: row.getId(),
          field: property.getId(),
          newValue: command.value,
        },
        context,
      );
      this.rowChangePublisher.publish(
        database,
        { scope: 'rows', calendar: true },
        context,
      );

      return savedValue;
    } catch (error) {
      if (error instanceof Error) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }
  }
}
