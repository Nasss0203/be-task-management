import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { CONTENT_TYPES } from 'src/modules/content/content.types';
import type { PageRepository } from 'src/modules/content/domain/repositories/page.repository';

import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import { DeletePageCommand } from './delete-page.command';
import type { PageActivityRecorder } from 'src/modules/content/application/ports/page-activity-recorder.port';

import { PAGE_TREE_CHANGED } from 'src/modules/content/application/realtime/page-tree-realtime.events';
import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';

@Injectable()
export class DeletePageHandler {
  constructor(
    @Inject(CONTENT_TYPES.repositories.PageRepository)
    private readonly pageRepo: PageRepository,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
    @Inject(CONTENT_TYPES.ports.PageActivityRecorder)
    private readonly activity: PageActivityRecorder,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(command: DeletePageCommand): Promise<void> {
    await this.uow.runInTransaction(async (manager) => {
      await this.pageRepo.lockWorkspaceHierarchy(command.workspaceId, manager);
      /** 1. Find the current page. */
      const page = await this.pageRepo.findById(command.pageId, manager);

      if (!page) {
        throw new NotFoundException('Page not found');
      }

      /** 2. Ensure the page belongs to the requested workspace. */
      if (page.getWorkspaceId() !== command.workspaceId) {
        throw new NotFoundException('Page not found in workspace');
      }

      /** 3. Soft delete the complete page hierarchy. */
      await this.pageRepo.softDeleteHierarchy(
        command.pageId,
        command.userId,
        manager,
      );
      await this.activity.record(
        {
          actorId: command.userId,
          pageId: command.pageId,
          action: 'PAGE_DELETED',
        },
        manager,
      );
      this.realtime.publish(
        workspaceRoom(command.workspaceId),
        PAGE_TREE_CHANGED,
      );
    });
  }
}
