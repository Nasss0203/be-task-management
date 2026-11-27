import type { AdminRequestClient } from '../../../domain/audit/admin-action';

export class RejectAdminLimitRequestCommand {
  constructor(
    public readonly actorUserId: string,
    public readonly requestId: string,
    public readonly reason: string,
    public readonly client: AdminRequestClient = {},
  ) {}
}
