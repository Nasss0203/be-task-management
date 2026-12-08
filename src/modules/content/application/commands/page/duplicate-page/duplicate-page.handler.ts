import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { CONTENT_TYPES } from 'src/modules/content/content.types';

import { Page } from 'src/modules/content/domain/aggregates/page/page.aggregate';

import { PageBlock } from 'src/modules/content/domain/entities/page-block.entity';

import type { PageBlockRepository } from 'src/modules/content/domain/repositories/page-block.repository';

import type { PageRepository } from 'src/modules/content/domain/repositories/page.repository';

import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';

import { PERMISSIONS } from 'src/modules/permission/domain/permissions/permission-code';

import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';

import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

import { PageResponseDto } from '../../../dto/page/response/page.response.dto';

import { DuplicatePageCommand } from './duplicate-page.command';
import { PagePublicationTreeService } from '../../../services/page-publication-tree.service';
import { PublicSubdomainAllocatorService } from '../../../services/public-subdomain-allocator.service';
import type { PageActivityRecorder } from 'src/modules/content/application/ports/page-activity-recorder.port';

import { PAGE_TREE_CHANGED } from 'src/modules/content/application/realtime/page-tree-realtime.events';
import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';

@Injectable()
export class DuplicatePageHandler {
  constructor(
    @Inject(CONTENT_TYPES.repositories.PageRepository)
    private readonly pageRepo: PageRepository,

    @Inject(CONTENT_TYPES.repositories.PageBlockRepository)
    private readonly pageBlockRepo: PageBlockRepository,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
    private readonly publicationTree: PagePublicationTreeService,
    private readonly subdomains: PublicSubdomainAllocatorService,
    @Inject(CONTENT_TYPES.ports.PageActivityRecorder)
    private readonly activity: PageActivityRecorder,
    private readonly authorizationService: AuthorizationService,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(command: DuplicatePageCommand): Promise<PageResponseDto> {
    return this.uow.runInTransaction(async (manager) => {
      await this.pageRepo.lockWorkspaceHierarchy(command.workspaceId, manager);
      /**
       * 1. Find source Page.
       */
      const sourcePage = await this.pageRepo.findById(command.pageId, manager);

      if (!sourcePage) {
        throw new NotFoundException('Page not found');
      }

      /**
       * 2. Verify Workspace.
       */
      if (sourcePage.getWorkspaceId() !== command.workspaceId) {
        throw new NotFoundException('Page not found in workspace');
      }

      const teamspaceId = sourcePage.getTeamspaceId();
      const [canReadSource, canCreateCopy] = await Promise.all([
        this.authorizationService.authorize({
          userId: command.userId,
          permissions: [PERMISSIONS.PAGE_READ],
          target: { type: 'page', id: command.pageId },
        }),
        this.authorizationService.authorize({
          userId: command.userId,
          permissions: [PERMISSIONS.PAGE_CREATE],
          target: teamspaceId
            ? {
                type: 'teamspace',
                id: teamspaceId,
                workspaceId: command.workspaceId,
              }
            : { type: 'workspace', id: command.workspaceId },
        }),
      ]);

      if (!canReadSource || !canCreateCopy) {
        throw new ForbiddenException(
          'You do not have permission to duplicate this page',
        );
      }

      /**
       * 3. Duplicate Page.
       */
      const duplicatedPage = Page.create({
        workspaceId: sourcePage.getWorkspaceId(),

        teamspaceId: sourcePage.getTeamspaceId(),

        parentPageId: sourcePage.getParentPageId(),
        publicSubdomain: sourcePage.getParentPageId()
          ? null
          : await this.subdomains.allocate(
              `${sourcePage.getSlug() ?? sourcePage.getTitle()}-copy`,
              manager,
            ),

        title: `${sourcePage.getTitle()} copy`,

        icon: sourcePage.getIcon(),

        coverUrl: sourcePage.getCoverUrl(),

        createdBy: command.userId,

        slug: null,
      });

      const savedPage = await this.pageRepo.save(duplicatedPage, manager);
      await this.activity.record(
        {
          actorId: command.userId,
          pageId: savedPage.getId(),
          action: 'PAGE_CREATED',
        },
        manager,
      );
      await this.publicationTree.inheritNewPage(
        savedPage,
        command.userId,
        manager,
      );

      /**
       * 4. Load source PageBlocks.
       */
      const sourceBlocks = await this.pageBlockRepo.findByPageId(
        command.pageId,
        manager,
      );

      /**
       * 5. Build parent -> children map.
       */
      const childrenMap = new Map<string | null, typeof sourceBlocks>();

      for (const block of sourceBlocks) {
        const parentBlockId = block.getParentBlockId();

        const children = childrenMap.get(parentBlockId) ?? [];

        children.push(block);

        childrenMap.set(parentBlockId, children);
      }

      /**
       * Giữ đúng sibling order.
       */
      for (const children of childrenMap.values()) {
        children.sort((a, b) => a.getOrderIndex() - b.getOrderIndex());
      }

      /**
       * 6. Clone PageBlock tree.
       */
      const cloneBlocks = async (
        sourceParentId: string | null,
        newParentId: string | null,
      ): Promise<void> => {
        const children = childrenMap.get(sourceParentId) ?? [];

        for (const sourceBlock of children) {
          const duplicatedBlock = PageBlock.create({
            pageId: savedPage.getId(),

            parentBlockId: newParentId,

            type: sourceBlock.getType(),

            title: sourceBlock.getTitle(),

            positionX: sourceBlock.getPositionX(),

            positionY: sourceBlock.getPositionY(),

            width: sourceBlock.getWidth(),

            height: sourceBlock.getHeight(),

            orderIndex: sourceBlock.getOrderIndex(),

            content: structuredClone(sourceBlock.getContent()),

            styleConfig: structuredClone(sourceBlock.getStyleConfig()),

            dataConfig: structuredClone(sourceBlock.getDataConfig()),

            createdBy: command.userId,

            isOpen: sourceBlock.getIsOpen(),
          });

          const savedBlock = await this.pageBlockRepo.save(
            duplicatedBlock,
            manager,
          );

          await cloneBlocks(sourceBlock.getId(), savedBlock.getId());
        }
      };

      /**
       * Clone bắt đầu từ root blocks.
       */
      await cloneBlocks(null, null);
      this.realtime.publish(
        workspaceRoom(command.workspaceId),
        PAGE_TREE_CHANGED,
      );

      return PageResponseDto.fromDomain(savedPage);
    });
  }
}
