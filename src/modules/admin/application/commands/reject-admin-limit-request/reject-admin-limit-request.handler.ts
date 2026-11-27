import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import type {
  AdminLimitRequestItem,
  AdminLimitRequestStore,
} from '../../ports/admin-limit-request-store.port';
import { LimitRequestNotifier } from '../../services/limit-request-notifier.service';
import { RejectAdminLimitRequestCommand } from './reject-admin-limit-request.command';

@Injectable()
export class RejectAdminLimitRequestHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.LimitRequestStore)
    private readonly store: AdminLimitRequestStore,

    private readonly notifier: LimitRequestNotifier,
  ) {}

  async execute(
    command: RejectAdminLimitRequestCommand,
  ): Promise<AdminLimitRequestItem> {
    const rejected = await this.store.reject({
      requestId: command.requestId,
      reason: command.reason,
      actor: { userId: command.actorUserId, ...command.client },
    });

    if (!rejected) {
      const existing = await this.store.findById(command.requestId);
      throw existing
        ? new ConflictException('Limit request has already been reviewed')
        : new NotFoundException('Limit request not found');
    }

    await this.notifier.notifyReviewed(rejected);

    return rejected;
  }
}
