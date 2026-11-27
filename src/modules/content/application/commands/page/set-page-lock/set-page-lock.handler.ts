import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { CONTENT_TYPES } from 'src/modules/content/content.types';
import type { PageRepository } from 'src/modules/content/domain/repositories/page.repository';

import { SetPageLockCommand } from './set-page-lock.command';

export interface PageLockState {
  isLocked: boolean;
  lockedAt: Date | null;
  lockedBy: string | null;
}

@Injectable()
export class SetPageLockHandler {
  constructor(
    @Inject(CONTENT_TYPES.repositories.PageRepository)
    private readonly pageRepo: PageRepository,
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

    return {
      isLocked: page.isLocked(),
      lockedAt: page.getLockedAt(),
      lockedBy: page.getLockedBy(),
    };
  }
}
