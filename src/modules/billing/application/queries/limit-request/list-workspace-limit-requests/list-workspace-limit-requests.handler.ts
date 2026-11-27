import { Inject, Injectable } from '@nestjs/common';

import { BILLING_TYPES } from '../../../../billing.types';
import type {
  WorkspaceLimitRequest,
  WorkspaceLimitRequestRepository,
} from '../../../../domain/repositories/workspace-limit-request.repository';
import { ListWorkspaceLimitRequestsQuery } from './list-workspace-limit-requests.query';

@Injectable()
export class ListWorkspaceLimitRequestsHandler {
  constructor(
    @Inject(BILLING_TYPES.repositories.WorkspaceLimitRequestRepository)
    private readonly limitRequestRepository: WorkspaceLimitRequestRepository,
  ) {}

  execute(
    query: ListWorkspaceLimitRequestsQuery,
  ): Promise<WorkspaceLimitRequest[]> {
    return this.limitRequestRepository.listByWorkspace(query.workspaceId);
  }
}
