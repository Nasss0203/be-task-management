import type { AdminRequestClient } from '../../../domain/audit/admin-action';

export class ApproveAdminLimitRequestCommand {
  constructor(
    public readonly actorUserId: string,
    public readonly requestId: string,
    public readonly grantedAmount: number,
    public readonly client: AdminRequestClient = {},
  ) {}
}
