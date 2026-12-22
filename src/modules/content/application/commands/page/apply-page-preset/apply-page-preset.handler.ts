import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ContentPageProvisioningPort } from 'src/modules/content/application/ports/content-page-provisioning.port';
import { getPagePreset } from 'src/modules/content/application/services/page-presets';
import { CONTENT_TYPES } from 'src/modules/content/content.types';
import type { PageBlockRepository } from 'src/modules/content/domain/repositories/page-block.repository';
import type { PageRepository } from 'src/modules/content/domain/repositories/page.repository';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import { ApplyPagePresetCommand } from './apply-page-preset.command';
import type { PageActivityRecorder } from 'src/modules/content/application/ports/page-activity-recorder.port';

import { PAGE_TREE_CHANGED } from 'src/modules/content/application/realtime/page-tree-realtime.events';
import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';

@Injectable()
export class ApplyPagePresetHandler {
  constructor(
    @Inject(CONTENT_TYPES.repositories.PageBlockRepository)
    private readonly pageBlockRepo: PageBlockRepository,

    @Inject(CONTENT_TYPES.ports.PageProvisioning)
    private readonly pageProvisioning: ContentPageProvisioningPort,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
    @Inject(CONTENT_TYPES.ports.PageActivityRecorder)
    private readonly activity: PageActivityRecorder,
    @Inject(CONTENT_TYPES.repositories.PageRepository)
    private readonly pageRepo: PageRepository,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(command: ApplyPagePresetCommand): Promise<void> {
    const preset = getPagePreset(command.preset);

    await this.uow.runInTransaction(async (context) => {
      await this.pageBlockRepo.lockPageOrder(command.pageId, context);
      const page = await this.pageRepo.findById(command.pageId, context);

      if (!page) {
        throw new NotFoundException('Page not found');
      }

      const existingBlocks = await this.pageBlockRepo.findByPageId(
        command.pageId,
        context,
      );

      existingBlocks.forEach((block) => block.markAsDeleted(command.userId));
      await this.pageBlockRepo.saveMany(existingBlocks, context);

      await this.pageProvisioning.createBlocksFromSnapshot(
        {
          pageId: command.pageId,
          createdBy: command.userId,
          blocks: preset.blocks,
          database: preset.database,
        },
        context,
      );
      await this.activity.record(
        {
          actorId: command.userId,
          pageId: command.pageId,
          action: 'PAGE_UPDATED',
          kind: 'PRESET',
        },
        context,
      );
      this.realtime.publish(
        workspaceRoom(page.getWorkspaceId()),
        PAGE_TREE_CHANGED,
      );
    });
  }
}
