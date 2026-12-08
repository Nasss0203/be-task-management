import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  userRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { PersistenceContext } from 'src/shared/domain/persistence-context';
import { NotificationSourceType } from '../../domain/entities/notification.entity';
import { type NotificationRepository } from '../../domain/repositories/notification.repository';
import {
  UpdateInviteNotificationStatusServiceInput,
  UpdateNotificationService,
} from '../ports/update-notification.service.port';
import { NOTIFICATION_TYPES } from '../../notifications.types';
import { NOTIFICATION_REALTIME_EVENTS } from './notification-realtime.events';

@Injectable()
export class UpdateNotificationServiceImpl implements UpdateNotificationService {
  constructor(
    @Inject(NOTIFICATION_TYPES.repositories.NotificationRepository)
    private readonly notificationRepository: NotificationRepository,

    @Inject(REALTIME_PUBLISHER)
    private readonly realtimePublisher: RealtimePublisher,
  ) {}

  async updateInviteNotificationStatus(
    input: UpdateInviteNotificationStatusServiceInput,
    context?: PersistenceContext,
  ): Promise<number> {
    if (!input.inviteId) {
      throw new BadRequestException('inviteId is required');
    }

    if (!input.inviteStatus) {
      throw new BadRequestException('inviteStatus is required');
    }

    const receiverIds =
      await this.notificationRepository.updateInviteNotificationStatus(
        input,
        context,
      );

    this.publishChanged(receiverIds);

    return receiverIds.length;
  }

  async markAllAsRead(
    userId: string,
    workspaceId?: string,
    context?: PersistenceContext,
  ): Promise<number> {
    if (!userId) {
      throw new BadRequestException('userId is required');
    }

    const affected = await this.notificationRepository.markAllAsRead(
      userId,
      workspaceId,
      context,
    );

    if (affected > 0) {
      this.realtimePublisher.publish(userRoom(userId), {
        type: NOTIFICATION_REALTIME_EVENTS.read,
        payload: { workspaceId: workspaceId ?? null },
      });
    }

    return affected;
  }

  async markAsRead(
    notificationId: string,
    userId: string,
    context?: PersistenceContext,
  ): Promise<number> {
    if (!notificationId) {
      throw new BadRequestException('notificationId is required');
    }

    if (!userId) {
      throw new BadRequestException('userId is required');
    }

    const affected = await this.notificationRepository.markAsRead(
      notificationId,
      userId,
      context,
    );

    if (affected > 0) {
      this.realtimePublisher.publish(userRoom(userId), {
        type: NOTIFICATION_REALTIME_EVENTS.read,
        payload: { notificationId },
      });
    }

    return affected;
  }

  async archiveBySources(
    sourceType: NotificationSourceType,
    sourceIds: string[],
    context?: PersistenceContext,
  ): Promise<number> {
    const receiverIds = await this.notificationRepository.archiveBySources(
      sourceType,
      sourceIds,
      context,
    );

    this.publishChanged(receiverIds);

    return receiverIds.length;
  }

  private publishChanged(receiverIds: string[]): void {
    new Set(receiverIds).forEach((receiverId) =>
      this.realtimePublisher.publish(userRoom(receiverId), {
        type: NOTIFICATION_REALTIME_EVENTS.changed,
        payload: {},
      }),
    );
  }
}
