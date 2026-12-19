import { Inject, Injectable, Logger } from '@nestjs/common';

import type { CreateNotificationService } from 'src/modules/notifications/application/ports/create-notification.service.port';
import {
  NotificationSenderType,
  NotificationSourceType,
  NotificationType,
} from 'src/modules/notifications/domain/entities/notification.entity';
import { NOTIFICATION_TYPES } from 'src/modules/notifications/notifications.types';

import { CONTENT_TYPES } from '../../content.types';
import type { ResourceAccessLevel } from '../../domain/constants/resource-access-level.constant';
import type { PageRepository } from '../../domain/repositories/page.repository';

interface PageShareNotice {
  pageId: string;
  receiverId: string;
  actorId: string;
}

@Injectable()
export class PageShareNotifier {
  private readonly logger = new Logger(PageShareNotifier.name);

  constructor(
    @Inject(NOTIFICATION_TYPES.services.CreateNotificationService)
    private readonly notifications: CreateNotificationService,

    @Inject(CONTENT_TYPES.repositories.PageRepository)
    private readonly pages: PageRepository,
  ) {}

  async notifyShared(
    notice: PageShareNotice & { accessLevel: ResourceAccessLevel },
  ): Promise<void> {
    await this.send(notice, (title) => ({
      type: NotificationType.PAGE_SHARED,
      title: 'A page was shared with you',
      message: `You can now open ${title}.`,
      actionUrl: `/page/${notice.pageId}`,
      metadata: { accessLevel: notice.accessLevel },
    }));
  }

  async notifyRemoved(notice: PageShareNotice): Promise<void> {
    await this.send(notice, (title) => ({
      type: NotificationType.PAGE_SHARE_REMOVED,
      title: 'Your page access was removed',
      message: `You can no longer open ${title}.`,
      actionUrl: null,
      metadata: null,
    }));
  }

  private async send(
    notice: PageShareNotice,
    content: (pageTitle: string) => {
      type: NotificationType;
      title: string;
      message: string;
      actionUrl: string | null;
      metadata: Record<string, unknown> | null;
    },
  ): Promise<void> {
    if (notice.receiverId === notice.actorId) return;

    try {
      const page = await this.pages.findById(notice.pageId);

      await this.notifications.createNotification({
        receiverId: notice.receiverId,
        senderType: NotificationSenderType.USER,
        actorId: notice.actorId,
        sourceType: NotificationSourceType.PAGE,
        sourceId: notice.pageId,
        workspaceId: page?.getWorkspaceId() ?? null,
        ...content(page?.getTitle() || 'Untitled'),
      });
    } catch (error) {
      this.logger.error(
        `Failed to notify page share change for page ${notice.pageId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
