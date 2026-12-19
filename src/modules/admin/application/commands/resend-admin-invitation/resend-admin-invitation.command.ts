import type { AdminRequestClient } from '../../../domain/audit/admin-action';

export class ResendAdminInvitationCommand {
  constructor(
    public readonly actorUserId: string,
    public readonly targetUserId: string,
    public readonly client: AdminRequestClient = {},
  ) {}
}
