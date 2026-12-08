import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  pageRoom,
  REALTIME_PUBLISHER,
  type RealtimePublisher,
} from 'src/shared/application/ports/realtime-publisher.port';
import type { PersistenceContext } from 'src/shared/domain/persistence-context';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

import {
  DATABASE_ROWS_CHANGED_EVENT,
  type DatabaseChange,
  type DatabaseRowChangePublisher,
  type DatabaseRowsChangedEvent,
} from '../../application/ports/database-row-change-publisher.port';

@Injectable()
export class EventEmitterDatabaseRowChangePublisher implements DatabaseRowChangePublisher {
  private readonly pending = new WeakMap<object, Map<string, DatabaseChange>>();

  constructor(
    private readonly eventEmitter: EventEmitter2,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly unitOfWork: UnitOfWork,
  ) {}

  publish(
    database: Parameters<DatabaseRowChangePublisher['publish']>[0],
    change: DatabaseChange,
    context?: PersistenceContext,
  ): void {
    const databaseId = database.getId();
    const pageId = database.getPageId();
    if (!context || typeof context !== 'object') {
      this.unitOfWork.afterCommit(() => this.emit(databaseId, pageId, change));
      return;
    }

    let changes = this.pending.get(context);
    if (!changes) {
      changes = new Map();
      this.pending.set(context, changes);
    }
    const previous = changes.get(databaseId);
    if (previous) {
      previous.scope =
        previous.scope === change.scope ? previous.scope : 'schema';
      previous.calendar ||= change.calendar;
      return;
    }

    const pendingChange = { ...change };
    changes.set(databaseId, pendingChange);
    const transactionChanges = changes;
    this.unitOfWork.afterCommit(() => {
      transactionChanges.delete(databaseId);
      this.emit(databaseId, pageId, pendingChange);
    });
  }

  private emit(
    databaseId: string,
    pageId: string,
    change: DatabaseChange,
  ): void {
    this.realtime.publish(pageRoom(pageId), {
      type: 'database.changed',
      payload: { databaseId, scope: change.scope },
    });
    if (change.calendar) {
      const event: DatabaseRowsChangedEvent = { databaseId };
      this.eventEmitter.emit(DATABASE_ROWS_CHANGED_EVENT, event);
    }
  }
}
