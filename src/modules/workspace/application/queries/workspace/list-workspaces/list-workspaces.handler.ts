import { Inject, Injectable } from '@nestjs/common';
import type { WorkspaceEntitlementPort } from 'src/modules/billing/application/ports/workspace-entitlement.port';
import { BILLING_TYPES } from 'src/modules/billing/billing.types';
import { WorkspaceResponseDto } from 'src/modules/workspace/application/dto/workspace/response/workspaces.response.dto';
import { WorkspaceMembershipType } from 'src/modules/workspace/domain/enums/workspace-membership-type.enum';
import type { WorkspaceRepository } from 'src/modules/workspace/domain/repositories/workspace.repository';
import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';
import { ListWorkspacesQuery } from './list-workspaces.query';

@Injectable()
export class ListWorkspacesHandler {
  constructor(
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceRepository)
    private readonly workspaceRepository: WorkspaceRepository,

    @Inject(BILLING_TYPES.services.WorkspaceEntitlementPort)
    private readonly entitlements: WorkspaceEntitlementPort,
  ) {}

  async execute(query: ListWorkspacesQuery): Promise<WorkspaceResponseDto[]> {
    const rows = await this.workspaceRepository.findWithMembershipByUserId(
      query.userId,
    );

    const plans = await this.entitlements.getPlans(
      rows
        .filter((row) => row.membershipType !== WorkspaceMembershipType.GUEST)
        .map((row) => row.workspace.getId()),
    );

    return rows.map(({ workspace, membershipType }) => ({
      ...WorkspaceResponseDto.fromDomain(workspace),
      membershipType,
      plan: plans.get(workspace.getId()),
    }));
  }
}
