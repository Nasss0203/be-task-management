import type { AdminRequestClient } from '../../../domain/audit/admin-action';

export class RetryAdminFailedJobCommand {
  constructor(
    public readonly actorUserId: string,
    public readonly queue: string,
    public readonly jobId: string,
    public readonly client: AdminRequestClient = {},
  ) {}
}
