import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  userRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { PersistenceContext } from 'src/shared/domain/persistence-context';
import {
  NotificationModel,
  NotificationSenderType,
  NotificationSourceType,
} from '../../domain/entities/notification.entity';
import { type NotificationRepository } from '../../domain/repositories/notification.repository';
import { NOTIFICATION_TYPES } from '../../notifications.types';
import {
  CreateNotificationService,
  CreateNotificationServiceInput,
} from '../ports/create-notification.service.port';
import { NOTIFICATION_CREATED_EVENT } from './notification-created.event';
import { NOTIFICATION_REALTIME_EVENTS } from './notification-realtime.events';

@Injectable()
export class CreateNotificationServiceImpl implements CreateNotificationService {
  constructor(
    @Inject(NOTIFICATION_TYPES.repositories.NotificationRepository)
    private readonly notificationRepository: NotificationRepository,

    private readonly eventEmitter: EventEmitter2,

    @Inject(REALTIME_PUBLISHER)
    private readonly realtimePublisher: RealtimePublisher,
  ) {}

  async createNotification(
    input: CreateNotificationServiceInput,
    context?: PersistenceContext,
  ): Promise<NotificationModel> {
    if (!input.receiverId) {
      throw new BadRequestException('receiverId is required');
    }

    if (!input.title || input.title.trim() === '') {
      throw new BadRequestException('Notification title is required');
    }

    const notification = await this.notificationRepository.saveNotification(
      {
        receiverId: input.receiverId,

        senderType: input.senderType ?? NotificationSenderType.SYSTEM,
        actorId: input.actorId ?? null,

        sourceType: input.sourceType ?? NotificationSourceType.SYSTEM,
        sourceId: input.sourceId ?? null,

        workspaceId: input.workspaceId ?? null,

        type: input.type,

        title: input.title.trim(),
        message: input.message ?? null,
        actionUrl: input.actionUrl ?? null,

        metadata: input.metadata ?? null,

        readAt: null,
        archivedAt: null,
      },
      context,
    );

    this.emitCreated(notification);

    return notification;
  }

  async createNotificationOnce(
    deliveryId: string,
    input: CreateNotificationServiceInput,
  ): Promise<NotificationModel | null> {
    if (!input.receiverId || !input.title?.trim()) {
      throw new BadRequestException(
        'Notification recipient and title are required',
      );
    }
    const notification =
      await this.notificationRepository.insertNotificationIfAbsent({
        id: deliveryId,
        receiverId: input.receiverId,
        senderType: input.senderType ?? NotificationSenderType.SYSTEM,
        actorId: input.actorId ?? null,
        sourceType: input.sourceType ?? NotificationSourceType.SYSTEM,
        sourceId: input.sourceId ?? null,
        workspaceId: input.workspaceId ?? null,
        type: input.type,
        title: input.title.trim(),
        message: input.message ?? null,
        actionUrl: input.actionUrl ?? null,
        metadata: input.metadata ?? null,
        readAt: null,
        archivedAt: null,
      });
    if (notification) this.emitCreated(notification);
    return notification;
  }

  private emitCreated(notification: NotificationModel): void {
    this.realtimePublisher.publish(userRoom(notification.receiverId), {
      type: NOTIFICATION_REALTIME_EVENTS.created,
      payload: {
        notificationId: notification.id,
        workspaceId: notification.workspaceId,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        actionUrl: notification.actionUrl,
      },
    });

    this.eventEmitter.emit(NOTIFICATION_CREATED_EVENT, {
      recipientUserId: notification.receiverId,
      notification: {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        actionUrl: notification.actionUrl,

        senderType: notification.senderType,
        actorId: notification.actorId,

        sourceType: notification.sourceType,
        sourceId: notification.sourceId,

        workspaceId: notification.workspaceId,

        metadata: notification.metadata,

        isRead: Boolean(notification.readAt),
        readAt: notification.readAt,
        archivedAt: notification.archivedAt,

        createdAt: notification.createdAt,
      },
    });
  }
}
