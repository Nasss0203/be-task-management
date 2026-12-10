import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  ADMIN_CHANGED,
  ADMIN_ROOM,
  type AdminChangeKind,
  type AdminChangeNotifier,
} from 'src/shared/application/ports/realtime-publisher.port';

import { RealtimeGateway } from './realtime.gateway';

export const ADMIN_CHANGE_FLUSH_MS = 2_000;

@Injectable()
export class AdminChangeBroadcaster
  implements AdminChangeNotifier, OnModuleDestroy
{
  private readonly logger = new Logger(AdminChangeBroadcaster.name);
  private readonly pending = new Set<AdminChangeKind>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly moduleRef: ModuleRef) {}

  notify(kind: AdminChangeKind): void {
    this.pending.add(kind);
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), ADMIN_CHANGE_FLUSH_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending.clear();
  }

  private flush(): void {
    const kinds = [...this.pending];
    this.pending.clear();
    this.timer = null;
    const gateway = this.moduleRef.get(RealtimeGateway);

    for (const kind of kinds) {
      try {
        gateway.emitToRoom(ADMIN_ROOM, {
          type: ADMIN_CHANGED,
          payload: { kind },
        });
      } catch (error) {
        this.logger.debug(
          `Admin change broadcast failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
}
