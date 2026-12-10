import { Injectable } from '@nestjs/common';
import type {
  EntityMetadata,
  EntitySubscriberInterface,
  InsertEvent,
  RecoverEvent,
  RemoveEvent,
  SoftRemoveEvent,
  UpdateEvent,
} from 'typeorm';
import { DataSource } from 'typeorm';

import { AdminChangeBroadcaster } from './admin-change.broadcaster';
import { ADMIN_KINDS_BY_TABLE } from './admin-change-table-kinds';

@Injectable()
export class AdminChangeSubscriber implements EntitySubscriberInterface {
  constructor(
    dataSource: DataSource,
    private readonly broadcaster: AdminChangeBroadcaster,
  ) {
    dataSource.subscribers.push(this);
  }

  afterInsert(event: InsertEvent<unknown>): void {
    this.changed(event.metadata);
  }

  afterUpdate(event: UpdateEvent<unknown>): void {
    this.changed(event.metadata);
  }

  afterRemove(event: RemoveEvent<unknown>): void {
    this.changed(event.metadata);
  }

  afterSoftRemove(event: SoftRemoveEvent<unknown>): void {
    this.changed(event.metadata);
  }

  afterRecover(event: RecoverEvent<unknown>): void {
    this.changed(event.metadata);
  }

  private changed(metadata: EntityMetadata | undefined): void {
    const kinds = metadata ? ADMIN_KINDS_BY_TABLE.get(metadata.tableName) : [];
    for (const kind of kinds ?? []) {
      this.broadcaster.notify(kind);
    }
  }
}
