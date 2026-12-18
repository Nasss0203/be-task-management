import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { CONTENT_TYPES } from 'src/modules/content/content.types';

import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { PERMISSIONS } from 'src/modules/permission/domain/permissions/permission-code';

import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

import type { PageShareRepository } from '../../../../domain/repositories/page-share.repository';

import { RemovePageShareCommand } from './remove-page-share.command';
import { PageShareNotifier } from '../../../services/page-share-notifier.service';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  pageRoom,
  userRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { pageAccessChanged } from 'src/modules/content/application/realtime/page-access-realtime.events';

@Injectable()
export class RemovePageShareHandler {
  constructor(
    @Inject(CONTENT_TYPES.repositories.PageShareRepository)
    private readonly pageShareRepository: PageShareRepository,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly unitOfWork: UnitOfWork,

    private readonly authorizationService: AuthorizationService,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,

    private readonly pageShareNotifier: PageShareNotifier,
  ) {}

  async execute(command: RemovePageShareCommand): Promise<void> {
    const removed = await this.unitOfWork.runInTransaction(async (manager) => {
      /**
       * 1. Tìm PageShare
       */
      const share = await this.pageShareRepository.findById(
        command.shareId,
        manager,
      );

      if (!share) {
        throw new NotFoundException('Page share not found');
      }

      /**
       * 2. Check quyền quản lý share
       */
      const isSelfLeave = share.getUserId() === command.userId;
      const allowed =
        isSelfLeave ||
        (await this.authorizationService.authorize({
          userId: command.userId,

          permissions: [PERMISSIONS.PAGE_SHARE_REMOVE],

          target: {
            type: 'page',
            id: share.getPageId(),
          },
        }));

      if (!allowed) {
        throw new ForbiddenException(
          'You do not have permission to remove this page share',
        );
      }

      /**
       * 3. Xóa quyền của user khỏi Page
       */
      await this.pageShareRepository.deleteByPageAndUser(
        share.getPageId(),
        share.getUserId(),
        manager,
      );

      const accessChanged = pageAccessChanged(share.getPageId());
      this.realtime.publish(pageRoom(share.getPageId()), accessChanged);
      this.realtime.publish(userRoom(share.getUserId()), accessChanged);
      this.realtime.evict(share.getUserId(), pageRoom(share.getPageId()));
      this.realtime.evict(share.getUserId(), 'presence:' + share.getPageId());

      return share;
    });

    await this.pageShareNotifier.notifyRemoved({
      pageId: removed.getPageId(),
      receiverId: removed.getUserId(),
      actorId: command.userId,
    });
  }
}
