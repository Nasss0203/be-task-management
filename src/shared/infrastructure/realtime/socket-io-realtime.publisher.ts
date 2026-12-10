import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  RealtimeEvent,
  RealtimePublisher,
} from 'src/shared/application/ports/realtime-publisher.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

import { RealtimeGateway } from './realtime.gateway';
import { currentSocketId } from './socket-id.middleware';

@Injectable()
export class SocketIoRealtimePublisher implements RealtimePublisher {
  private readonly logger = new Logger(SocketIoRealtimePublisher.name);

  constructor(
    private readonly gateway: RealtimeGateway,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly unitOfWork: UnitOfWork,
  ) {}

  evict(userId: string, room: string): void {
    this.afterCommit(() => this.gateway.removeUserFromRoom(userId, room));
  }

  revalidateUser(userId: string): void {
    this.afterCommit(() => this.gateway.revalidateUser(userId));
  }

  revalidateRoom(room: string): void {
    this.afterCommit(() => this.gateway.revalidateRoom(room));
  }

  private afterCommit(eviction: () => Promise<void>): void {
    this.unitOfWork.afterCommit(() => {
      eviction().catch((error: unknown) =>
        this.logger.warn(
          'Realtime eviction failed: ' +
            (error instanceof Error ? error.message : String(error)),
        ),
      );
    });
  }

  publish(room: string, event: RealtimeEvent): void {
    const exceptSocketId = currentSocketId();

    this.unitOfWork.afterCommit(() => {
      this.gateway.emitToRoom(room, event, exceptSocketId);
      if (!room.startsWith('page:')) return;

      const { rowId, databaseId, scope } = event.payload;
      const pageId = room.slice('page:'.length);
      if (event.type === 'page.blocks-changed' && rowId === null) {
        void this.gateway.emitToPublicPage(
          pageId,
          { type: event.type, payload: { rowId } },
          exceptSocketId,
        );
      } else if (
        event.type === 'database.changed' &&
        typeof databaseId === 'string' &&
        (scope === 'rows' || scope === 'schema' || scope === 'views')
      ) {
        void this.gateway.emitToPublicPage(
          pageId,
          { type: event.type, payload: { databaseId, scope } },
          exceptSocketId,
        );
      }
    });
  }
}
