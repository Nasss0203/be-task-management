import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { CONTENT_TYPES } from '../../../../content.types';
import { PageEditRequestStatus } from '../../../../domain/constants/page-edit-request-status.constant';
import type { PageEditRequestRepository } from '../../../../domain/repositories/page-edit-request.repository';

import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';

import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import { type UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';

import { PageEditRequestDto } from '../../../dto/page-edit-request/page-edit-request.dto';
import { PageEditRequestNotifier } from '../../../services/page-edit-request-notifier.service';
import { RejectPageEditRequestCommand } from './reject-page-edit-request.command';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  pageRoom,
  userRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { pageAccessChanged } from 'src/modules/content/application/realtime/page-access-realtime.events';

@Injectable()
export class RejectPageEditRequestHandler {
  constructor(
    @Inject(CONTENT_TYPES.repositories.PageEditRequestRepository)
    private readonly pageEditRequestRepository: PageEditRequestRepository,

    private readonly authorizationService: AuthorizationService,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly unitOfWork: UnitOfWork,

    private readonly notifier: PageEditRequestNotifier,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(
    command: RejectPageEditRequestCommand,
  ): Promise<PageEditRequestDto> {
    const saved = await this.unitOfWork.runInTransaction(async (manager) => {
      /**
       * 1. Tìm edit request.
       */
      const editRequest = await this.pageEditRequestRepository.findById(
        command.requestId,
        manager,
      );

      if (!editRequest) {
        throw new NotFoundException('Page edit request not found');
      }

      /**
       * 2. Người reject phải có quyền
       * quản lý Page Share.
       */
      const allowed = await this.authorizationService.authorize({
        userId: command.userId,

        permissions: [PERMISSIONS.PAGE_SHARE_UPDATE],

        target: {
          type: 'page',
          id: editRequest.getPageId(),
        },
      });

      if (!allowed) {
        throw new ForbiddenException(
          'You do not have permission to reject this request',
        );
      }

      /**
       * 3. Chỉ request PENDING mới được reject.
       */
      if (editRequest.getStatus() !== PageEditRequestStatus.PENDING) {
        throw new ConflictException(
          'Page edit request has already been reviewed',
        );
      }

      /**
       * 4. PENDING → REJECTED.
       *
       * Không thay đổi PageShare.
       */
      editRequest.reject(command.userId);

      /**
       * 5. Save request.
       */
      const savedRequest = await this.pageEditRequestRepository.save(
        editRequest,
        manager,
      );

      const accessChanged = pageAccessChanged(savedRequest.getPageId());
      this.realtime.publish(pageRoom(savedRequest.getPageId()), accessChanged);
      this.realtime.publish(userRoom(savedRequest.getUserId()), accessChanged);

      return savedRequest;
    });

    await this.notifier.notifyReviewed(saved, command.userId);

    return PageEditRequestDto.fromDomain(saved);
  }
}
