import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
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
import { ADMIN_TYPES } from '../../../admin.types';
import type {
  AdminLimitRequestItem,
  AdminLimitRequestStore,
} from '../../ports/admin-limit-request-store.port';
import { LimitRequestNotifier } from '../../services/limit-request-notifier.service';
import { RevokeAdminLimitRequestCommand } from './revoke-admin-limit-request.command';

@Injectable()
export class RevokeAdminLimitRequestHandler {
  private readonly logger = new Logger(RevokeAdminLimitRequestHandler.name);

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
    command: RevokeAdminLimitRequestCommand,
  ): Promise<AdminLimitRequestItem> {
    const revoked = await this.store.revoke({
      requestId: command.requestId,
      reason: command.reason,
      actor: { userId: command.actorUserId, ...command.client },
    });

    if (!revoked) {
      const existing = await this.store.findById(command.requestId);
      throw existing
        ? new ConflictException('Only an approved limit can be revoked')
        : new NotFoundException('Limit request not found');
    }

    await this.notifier.notifyRevoked(
      revoked,
      await this.currentLimit(revoked),
    );

    this.realtime.publish(ADMIN_ROOM, {
      type: ADMIN_CHANGED,
      payload: { kind: 'limit-requests' },
    });

    return revoked;
  }

  private async currentLimit(
    request: AdminLimitRequestItem,
  ): Promise<number | null> {
    try {
      const entitlements = await this.entitlements.getEntitlements(
        request.workspace.id,
      );
      const limit = entitlements.features.find(
        (feature) => feature.code === request.featureCode,
      )?.limit;
      return typeof limit === 'number' ? limit : null;
    } catch (error) {
      this.logger.error(
        `Failed to read the limit after revoking request ${request.id}`,
        error instanceof Error ? error.stack : undefined,
      );
      return null;
    }
  }
}
