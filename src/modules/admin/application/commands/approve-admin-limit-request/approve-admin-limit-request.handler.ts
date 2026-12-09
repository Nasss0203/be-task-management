import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ADMIN_ROOM,
  ADMIN_CHANGED,
  REALTIME_PUBLISHER,
  type RealtimePublisher,
} from 'src/shared/application/ports/realtime-publisher.port';

import type { WorkspaceEntitlementPort } from 'src/modules/billing/application/ports/workspace-entitlement.port';
import { BILLING_TYPES } from 'src/modules/billing/billing.types';
import { isRequestableLimitFeature } from 'src/modules/billing/domain/repositories/workspace-limit-request.repository';
import { ADMIN_TYPES } from '../../../admin.types';
import type {
  AdminLimitRequestItem,
  AdminLimitRequestStore,
} from '../../ports/admin-limit-request-store.port';
import { LimitRequestNotifier } from '../../services/limit-request-notifier.service';
import { ApproveAdminLimitRequestCommand } from './approve-admin-limit-request.command';

@Injectable()
export class ApproveAdminLimitRequestHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.LimitRequestStore)
    private readonly store: AdminLimitRequestStore,

    @Inject(BILLING_TYPES.services.WorkspaceEntitlementPort)
    private readonly entitlements: WorkspaceEntitlementPort,

    private readonly notifier: LimitRequestNotifier,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(
    command: ApproveAdminLimitRequestCommand,
  ): Promise<AdminLimitRequestItem> {
    const request = await this.store.findById(command.requestId);

    if (!request) {
      throw new NotFoundException('Limit request not found');
    }

    if (request.status !== 'PENDING') {
      throw new ConflictException('Limit request has already been reviewed');
    }

    if (!isRequestableLimitFeature(request.featureCode)) {
      throw new BadRequestException(
        'This limit can no longer be raised by request',
      );
    }

    const entitlements = await this.entitlements.getEntitlements(
      request.workspace.id,
    );
    const currentLimit = entitlements.features.find(
      (feature) => feature.code === request.featureCode,
    )?.limit;

    if (typeof currentLimit !== 'number') {
      throw new BadRequestException(
        'The workspace plan has no numeric value for this limit',
      );
    }

    if (command.grantedAmount <= currentLimit) {
      throw new BadRequestException(
        `Granted amount must be greater than the current limit (${currentLimit})`,
      );
    }

    const approved = await this.store.approve({
      requestId: command.requestId,
      grantedAmount: command.grantedAmount,
      planId: entitlements.plan.id,
      actor: { userId: command.actorUserId, ...command.client },
    });

    if (!approved) {
      throw new ConflictException('Limit request has already been reviewed');
    }

    await this.notifier.notifyReviewed(approved);

    this.realtime.publish(ADMIN_ROOM, {
      type: ADMIN_CHANGED,
      payload: { kind: 'limit-requests' },
    });

    return approved;
  }
}
