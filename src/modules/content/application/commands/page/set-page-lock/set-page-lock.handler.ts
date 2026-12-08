import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { CONTENT_TYPES } from 'src/modules/content/content.types';
import type { PageRepository } from 'src/modules/content/domain/repositories/page.repository';

import { SetPageLockCommand } from './set-page-lock.command';

export interface PageLockState {
  isLocked: boolean;
  lockedAt: Date | null;
  lockedBy: string | null;
}

import { PAGE_TREE_CHANGED } from 'src/modules/content/application/realtime/page-tree-realtime.events';
import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';

@Injectable()
export class SetPageLockHandler {
  constructor(
    @Inject(CONTENT_TYPES.repositories.PageRepository)
    private readonly pageRepo: PageRepository,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(command: SetPageLockCommand): Promise<PageLockState> {
    await this.pageRepo.setLocked(
      command.pageId,
      command.locked ? command.actorId : null,
    );

    const page = await this.pageRepo.findById(command.pageId);

    if (!page) {
      throw new NotFoundException('Page not found');
    }

    this.realtime.publish(
      workspaceRoom(page.getWorkspaceId()),
      PAGE_TREE_CHANGED,
    );

    return {
      isLocked: page.isLocked(),
      lockedAt: page.getLockedAt(),
      lockedBy: page.getLockedBy(),
    };
  }
}
