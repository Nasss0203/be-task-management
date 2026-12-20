import type { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';
import type { AdminRequestClient } from '../../../domain/audit/admin-action';

export class InviteAdminUserCommand {
  constructor(
    public readonly actorUserId: string,
    public readonly contactEmail: string,
    public readonly accountName: string | undefined,
    public readonly systemRole: SystemRole,
    public readonly client: AdminRequestClient = {},
  ) {}
}
