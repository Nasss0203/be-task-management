import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DATABASE_TYPES } from '../../../database.types';
import { type DatabaseRowRepository } from '../../../domain/repositories/database-row.repository';

import { ChangeDatabaseRowParentCommand } from './change-database-row-parent.command';
import { wouldCreateCycle } from './row-tree';
import type { DatabaseActivityRecorder } from '../../ports/database-activity-recorder.port';
import type { DatabaseRowChangePublisher } from '../../ports/database-row-change-publisher.port';

import type { DatabaseRepository } from '../../../domain/repositories/database.repository';

@Injectable()
export class ChangeDatabaseRowParentHandler {
  constructor(
    @Inject(DATABASE_TYPES.repositories.DatabaseRowRepository)
    private readonly databaseRowRepository: DatabaseRowRepository,
    @Inject(DATABASE_TYPES.ports.DatabaseActivityRecorder)
    private readonly activityRecorder: DatabaseActivityRecorder,
    @Inject(DATABASE_TYPES.ports.DatabaseRowChangePublisher)
    private readonly rowChangePublisher: DatabaseRowChangePublisher,
    @Inject(DATABASE_TYPES.repositories.DatabaseRepository)
    private readonly databaseRepository: DatabaseRepository,
  ) {}

  async execute(
    command: ChangeDatabaseRowParentCommand,
  ): Promise<{ id: string; parentRowId: string | null }> {
    const row = await this.databaseRowRepository.findById(command.rowId);

    if (!row) {
      throw new NotFoundException('Database row not found');
    }

    if (command.parentRowId !== null) {
      const rows = await this.databaseRowRepository.findByDatabaseId(
        row.getDatabaseId(),
      );
      const tree = rows.map((item) => ({
        id: item.getId(),
        parentRowId: item.getParentRowId(),
      }));

      if (!tree.some((item) => item.id === command.parentRowId)) {
        throw new BadRequestException(
          'Parent row must belong to the same database',
        );
      }

      if (wouldCreateCycle(tree, row.getId(), command.parentRowId)) {
        throw new BadRequestException(
          'A row cannot be moved under itself or its sub-tasks',
        );
      }
    }

    const database = await this.databaseRepository.findById(
      row.getDatabaseId(),
    );
    if (!database) {
      throw new NotFoundException('Database not found');
    }

    const previousParentRowId = row.getParentRowId();
    row.changeParent(command.parentRowId);
    await this.databaseRowRepository.updateParent(
      row.getId(),
      row.getParentRowId(),
    );
    if (previousParentRowId !== row.getParentRowId()) {
      await this.activityRecorder.record({
        actorId: command.actorId,
        databaseId: row.getDatabaseId(),
        action: 'DATABASE_ROW_MOVED',
        rowId: row.getId(),
        kind: 'PARENT_CHANGED',
      });
      this.rowChangePublisher.publish(database, {
        scope: 'rows',
        calendar: true,
      });
    }

    return { id: row.getId(), parentRowId: row.getParentRowId() };
  }
}
