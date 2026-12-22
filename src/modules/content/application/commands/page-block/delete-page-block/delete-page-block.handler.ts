import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PageBlockMentionService } from 'src/modules/content/application/services/page-block-mention.service';
import { PageBlockColumnCleanupService } from 'src/modules/content/application/services/page-block-column-cleanup.service';
import { CONTENT_TYPES } from 'src/modules/content/content.types';
import type { PageBlock } from 'src/modules/content/domain/entities/page-block.entity';
import type { PageBlockRepository } from 'src/modules/content/domain/repositories/page-block.repository';
import type { PageRepository } from 'src/modules/content/domain/repositories/page.repository';
import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import { DeletePageBlockCommand } from './delete-page-block.command';
import type { PageActivityRecorder } from 'src/modules/content/application/ports/page-activity-recorder.port';
import { pageBlocksChanged } from 'src/modules/content/application/realtime/page-block-realtime.events';
import {
  pageRoom,
  REALTIME_PUBLISHER,
  type RealtimePublisher,
} from 'src/shared/application/ports/realtime-publisher.port';

const PAGE_BLOCK_SUBTREE_GUARD_LIMIT = 10000;

@Injectable()
export class DeletePageBlockHandler {
  constructor(
    @Inject(CONTENT_TYPES.repositories.PageBlockRepository)
    private readonly pageBlockRepo: PageBlockRepository,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
    @Inject(CONTENT_TYPES.repositories.PageRepository)
    private readonly pageRepo: PageRepository,
    @Inject(CONTENT_TYPES.ports.PageActivityRecorder)
    private readonly activity: PageActivityRecorder,
    private readonly columnCleanup: PageBlockColumnCleanupService,
    private readonly mentions: PageBlockMentionService,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(command: DeletePageBlockCommand): Promise<void> {
    const deletedIds = await this.uow.runInTransaction(async (context) => {
      await this.pageBlockRepo.lockPageOrderOfBlock(command.blockId, context);
      const block = await this.pageBlockRepo.findById(command.blockId, context);
      if (!block) {
        throw new NotFoundException('Page block not found');
      }

      const subtree = await this.collectActiveSubtree(block, context);
      subtree.forEach((subtreeBlock) => {
        subtreeBlock.markAsDeleted(command.userId);
      });

      await this.pageBlockRepo.saveMany(subtree, context);
      await this.pageRepo.touch(block.getPageId(), context);
      await this.activity.record(
        {
          actorId: command.userId,
          pageId: block.getPageId(),
          blockId: block.getId(),
          action: 'PAGE_BLOCK_DELETED',
        },
        context,
      );

      await this.columnCleanup.tidy(
        block.getParentBlockId(),
        command.userId,
        context,
      );

      this.realtime.publish(
        pageRoom(block.getPageId()),
        pageBlocksChanged(block.getRowId()),
      );

      return subtree.map((subtreeBlock) => subtreeBlock.getId());
    });

    await this.mentions.afterDelete(deletedIds);
  }

  private async collectActiveSubtree(
    root: PageBlock,
    context?: PersistenceContext,
  ): Promise<PageBlock[]> {
    const visitedBlockIds = new Set<string>();
    const subtree: PageBlock[] = [];
    const stack = [root];

    while (stack.length > 0) {
      const current = stack.pop()!;

      if (visitedBlockIds.has(current.getId())) {
        throw new BadRequestException('Invalid page block hierarchy');
      }

      visitedBlockIds.add(current.getId());
      subtree.push(current);

      if (subtree.length > PAGE_BLOCK_SUBTREE_GUARD_LIMIT) {
        throw new BadRequestException('Invalid page block hierarchy');
      }

      const children = await this.pageBlockRepo.findActiveChildren(
        current.getId(),
        context,
      );
      stack.push(...children);
    }

    return subtree;
  }
}
