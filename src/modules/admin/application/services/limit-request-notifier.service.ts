import { Inject, Injectable, Logger } from '@nestjs/common';

import type { CreateNotificationService } from 'src/modules/notifications/application/ports/create-notification.service.port';
import {
  NotificationSenderType,
  NotificationSourceType,
  NotificationType,
} from 'src/modules/notifications/domain/entities/notification.entity';
import { NOTIFICATION_TYPES } from 'src/modules/notifications/notifications.types';
import type { AdminLimitRequestItem } from '../ports/admin-limit-request-store.port';

const LIMIT_LABELS: Record<string, (amount: number) => string> = {
  MAX_MEMBERS: (amount) => `${amount} members`,
  MAX_TEAMSPACES: (amount) => `${amount} teamspaces`,
  MAX_STORAGE_MB: (amount) => `${amount} MB of storage`,
  MAX_FILE_SIZE_MB: (amount) => `${amount} MB per file`,
};

function describeAmount(featureCode: string, amount: number): string {
  return LIMIT_LABELS[featureCode]?.(amount) ?? `${featureCode}: ${amount}`;
}

function messageFor(request: AdminLimitRequestItem): string {
  const workspaceName = request.workspace.name ?? 'Your workspace';

  if (request.status === 'APPROVED') {
    const granted = request.grantedAmount ?? request.requestedAmount;
    return `${workspaceName} now has up to ${describeAmount(request.featureCode, granted)}.`;
  }

  const requested = describeAmount(
    request.featureCode,
    request.requestedAmount,
  );
  return `Request for ${requested} in ${workspaceName} was rejected. Reason: ${request.rejectionReason ?? '-'}`;
}

function revokedMessageFor(
  request: AdminLimitRequestItem,
  currentLimit: number | null,
): string {
  const workspaceName = request.workspace.name ?? 'Your workspace';
  const limit =
    currentLimit === null
      ? 'its plan limit'
      : describeAmount(request.featureCode, currentLimit);
  return `${workspaceName} is back to ${limit}. Reason: ${request.revocationReason ?? '-'}`;
}

@Injectable()
export class LimitRequestNotifier {
  private readonly logger = new Logger(LimitRequestNotifier.name);

  constructor(
    @Inject(NOTIFICATION_TYPES.services.CreateNotificationService)
    private readonly createNotificationService: CreateNotificationService,
  ) {}

  async notifyReviewed(request: AdminLimitRequestItem): Promise<void> {
    if (
      !request.requester ||
      (request.status !== 'APPROVED' && request.status !== 'REJECTED')
    ) {
      return;
    }

    const approved = request.status === 'APPROVED';

    try {
      await this.createNotificationService.createNotification({
        receiverId: request.requester.id,
        senderType: NotificationSenderType.SYSTEM,
        sourceType: NotificationSourceType.WORKSPACE,
        sourceId: request.workspace.id,
        workspaceId: request.workspace.id,
        type: approved
          ? NotificationType.WORKSPACE_LIMIT_REQUEST_APPROVED
          : NotificationType.WORKSPACE_LIMIT_REQUEST_REJECTED,
        title: approved ? 'Limit request approved' : 'Limit request rejected',
        message: messageFor(request),
        metadata: {
          limitRequestId: request.id,
          featureCode: request.featureCode,
          grantedAmount: request.grantedAmount,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to notify the result of limit request ${request.id}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  async notifyRevoked(
    request: AdminLimitRequestItem,
    currentLimit: number | null,
  ): Promise<void> {
    if (!request.requester || request.status !== 'REVOKED') {
      return;
    }

    try {
      await this.createNotificationService.createNotification({
        receiverId: request.requester.id,
        senderType: NotificationSenderType.SYSTEM,
        sourceType: NotificationSourceType.WORKSPACE,
        sourceId: request.workspace.id,
        workspaceId: request.workspace.id,
        type: NotificationType.WORKSPACE_LIMIT_GRANT_REVOKED,
        title: 'Higher limit revoked',
        message: revokedMessageFor(request, currentLimit),
        metadata: {
          limitRequestId: request.id,
          featureCode: request.featureCode,
          currentLimit,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to notify the revocation of limit request ${request.id}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
