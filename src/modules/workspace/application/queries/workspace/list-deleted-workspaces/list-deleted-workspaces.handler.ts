import { Inject, Injectable } from '@nestjs/common';
import { WorkspaceResponseDto } from 'src/modules/workspace/application/dto/workspace/response/workspaces.response.dto';
import type { WorkspaceRole } from 'src/modules/workspace/domain/enums/workspace-role.enum';
import type { WorkspaceMemberRepository } from 'src/modules/workspace/domain/repositories/workspace-member.repository';
import type { WorkspaceRepository } from 'src/modules/workspace/domain/repositories/workspace.repository';
import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';
import { ListDeletedWorkspacesQuery } from './list-deleted-workspaces.query';

export type DeletedWorkspaceResponseDto = WorkspaceResponseDto & {
  role: WorkspaceRole | null;
};

@Injectable()
export class ListDeletedWorkspacesHandler {
  constructor(
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceRepository)
    private readonly workspaceRepository: WorkspaceRepository,
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceMemberRepository)
    private readonly workspaceMemberRepository: WorkspaceMemberRepository,
  ) {}

  async execute(
    query: ListDeletedWorkspacesQuery,
  ): Promise<DeletedWorkspaceResponseDto[]> {
    const workspaces = await this.workspaceRepository.findDeletedByUserId(
      query.userId,
    );

    return Promise.all(
      workspaces.map(async (workspace) => {
        const member =
          await this.workspaceMemberRepository.findByWorkspaceAndUser(
            workspace.getId(),
            query.userId,
          );

        return {
          ...WorkspaceResponseDto.fromDomain(workspace),
          role: member?.getRole() ?? null,
        };
      }),
    );
  }
}
