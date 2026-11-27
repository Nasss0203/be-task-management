import type { RequestableLimitFeature } from '../../../../domain/repositories/workspace-limit-request.repository';

export class CreateWorkspaceLimitRequestCommand {
  constructor(
    public readonly workspaceId: string,
    public readonly requestedBy: string,
    public readonly featureCode: RequestableLimitFeature,
    public readonly requestedAmount: number,
    public readonly reason: string,
  ) {}
}
