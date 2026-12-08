import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { randomUUID } from 'crypto';

import { DATABASE_TYPES } from '../../../database.types';

import { DatabaseProperty } from '../../../domain/aggregates/database/database-property.entity';
import { PropertyOption } from '../../../domain/aggregates/database/property-option.entity';
import { RowValue } from '../../../domain/aggregates/row/row-value.entity';

import { PropertyType } from '../../../domain/enums/property-type.enum';

import type { DatabaseRowRepository } from '../../../domain/repositories/database-row.repository';
import type { DatabaseViewRepository } from '../../../domain/repositories/database-view.repository';

import type { DatabaseRepository } from '../../../domain/repositories/database.repository';

import { DatabasePropertyDto } from '../../dto/database-property.dto';

import { DEFAULT_STATUS_OPTIONS } from 'src/modules/database/domain/constants/default-property-options.constant';
import { AddPropertyCommand } from './add-property.command';
import { PersistenceContext } from 'src/shared/domain/persistence-context';
import type { DatabaseActivityRecorder } from '../../ports/database-activity-recorder.port';
import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';

@Injectable()
export class AddPropertyHandler {
  constructor(
    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databaseRepository: DatabaseRepository,

    @Inject(DATABASE_TYPES.repositories.DatabaseViewRepository)
    private readonly databaseViewRepository: DatabaseViewRepository,

    @Inject(DATABASE_TYPES.repositories.DatabaseRowRepository)
    private readonly databaseRowRepository: DatabaseRowRepository,
    @Inject(DATABASE_TYPES.ports.DatabaseActivityRecorder)
    private readonly activityRecorder: DatabaseActivityRecorder,
    @Inject(DATABASE_TYPES.ports.DatabaseRowChangePublisher)
    private readonly rowChangePublisher: DatabaseRowChangePublisher,
  ) {}

  async execute(
    command: AddPropertyCommand,
    context?: PersistenceContext,
  ): Promise<DatabasePropertyDto> {
    const database = await this.databaseRepository.findById(
      command.databaseId,
      context,
    );

    if (!database) {
      throw new NotFoundException('Database not found');
    }

    const property = new DatabaseProperty(
      randomUUID(),
      database.getId(),
      command.name,
      command.type,
      false,
      true,
      String(database.getProperties().length),
    );

    if (command.type === PropertyType.STATUS) {
      for (const [index, option] of DEFAULT_STATUS_OPTIONS.entries()) {
        property.addOption(
          new PropertyOption(
            randomUUID(),
            option.name,
            option.color,
            String(index),
          ),
        );
      }
    }

    database.addProperty(property);

    await this.databaseRepository.save(database, context);
    await this.activityRecorder.record(
      {
        actorId: command.actorId,
        databaseId: database.getId(),
        action: 'DATABASE_PROPERTY_ADDED',
        propertyId: property.getId(),
      },
      context,
    );

    // Existing rows get the default status too, so none are left "without status".
    const defaultOption =
      command.type === PropertyType.STATUS
        ? property.getDefaultOption()
        : undefined;
    if (defaultOption) {
      const rows = await this.databaseRowRepository.findByDatabaseId(
        command.databaseId,
        context,
      );
      for (const row of rows) {
        row.setValue(
          property,
          new RowValue(
            randomUUID(),
            row.getId(),
            property.getId(),
            defaultOption.getId(),
          ),
        );
        await this.databaseRowRepository.save(row, context);
      }
    }

    const views = await this.databaseViewRepository.findByDatabaseId(
      command.databaseId,
      context,
    );

    for (const view of views) {
      view.addProperty({
        id: randomUUID(),
        propertyId: property.getId(),
        position: String(view.getProperties().length),
        visible: true,
        width: null,
      });

      await this.databaseViewRepository.save(view, context);
    }

    this.rowChangePublisher.publish(
      database,
      { scope: 'schema', calendar: Boolean(defaultOption) },
      context,
    );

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
  }
}
