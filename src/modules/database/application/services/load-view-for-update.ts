import { BadRequestException, NotFoundException } from '@nestjs/common';

import type { PersistenceContext } from 'src/shared/domain/persistence-context';

import type { Database } from '../../domain/aggregates/database/database.aggregate';
import type { DatabaseView } from '../../domain/aggregates/view/database-view.aggregate';
import type { DatabaseViewRepository } from '../../domain/repositories/database-view.repository';
import type { DatabaseRepository } from '../../domain/repositories/database.repository';

export async function loadViewForUpdate(
  databaseRepository: DatabaseRepository,
  databaseViewRepository: DatabaseViewRepository,
  target: { databaseId: string; viewId: string },
  context: PersistenceContext,
): Promise<{ view: DatabaseView; database: Database }> {
  await databaseRepository.lockForUpdate(target.databaseId, context);

  const view = await databaseViewRepository.findById(target.viewId, context);

  if (!view) {
    throw new NotFoundException('Database view not found');
  }

  if (view.getDatabaseId() !== target.databaseId) {
    throw new BadRequestException(
      'Database view does not belong to this database',
    );
  }

  const database = await databaseRepository.findById(
    target.databaseId,
    context,
  );

  if (!database) {
    throw new NotFoundException('Database not found');
  }

  return { view, database };
}
