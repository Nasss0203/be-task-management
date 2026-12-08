import type { PersistenceContext } from 'src/shared/domain/persistence-context';

import type { Database } from '../../domain/aggregates/database/database.aggregate';

export const DATABASE_ROWS_CHANGED_EVENT = 'database.rows.changed';

export type DatabaseRowsChangedEvent = {
  databaseId: string;
};

export type DatabaseChange = {
  scope: 'rows' | 'schema' | 'views';
  calendar?: boolean;
};

export interface DatabaseRowChangePublisher {
  publish(
    database: Pick<Database, 'getId' | 'getPageId'>,
    change: DatabaseChange,
    context?: PersistenceContext,
  ): void;
}
