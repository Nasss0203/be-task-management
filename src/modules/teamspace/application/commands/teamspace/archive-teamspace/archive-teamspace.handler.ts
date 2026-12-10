import { ACTIVITY_TYPES } from 'src/modules/activity/activity.types';
import { type CreateActivityService } from 'src/modules/activity/application/ports/create-activity.service.port';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/modules/activity/domain/entities/activity.entity';
import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';
import type { TeamspaceMemberRepository } from 'src/modules/teamspace/domain/repositories/teamspace-member.repository';
import type { TeamspaceRepository } from 'src/modules/teamspace/domain/repositories/teamspace.repository';
import { TEAMSPACE_TYPES } from 'src/modules/teamspace/teamspace.types';
import type { WorkspaceMemberRepository } from 'src/modules/workspace/domain/repositories/workspace-member.repository';
import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';
import { ArchiveTeamspaceCommand } from './archive-teamspace.command';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { teamspaceChanged } from 'src/modules/teamspace/application/realtime/teamspace-realtime.events';

@Injectable()
export class ArchiveTeamspaceHandler {
  constructor(
    @Inject(TEAMSPACE_TYPES.repositories.TeamspaceRepository)
    private readonly teamspaceRepo: TeamspaceRepository,
    private readonly authorizationService: AuthorizationService,
    @Inject(ACTIVITY_TYPES.services.CreateActivityService)
    private readonly createActivityService: CreateActivityService,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
    @Inject(TEAMSPACE_TYPES.repositories.TeamspaceMemberRepository)
    private readonly memberRepo: TeamspaceMemberRepository,
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceMemberRepository)
    private readonly workspaceMemberRepo: WorkspaceMemberRepository,
  ) {}

  async execute(command: ArchiveTeamspaceCommand): Promise<void> {
    const teamspace = await this.teamspaceRepo.findById(command.teamspaceId);
    if (!teamspace) {
      throw new NotFoundException('Teamspace not found');
    }

    if (
      !(await this.authorizationService.authorize({
        userId: command.userId,
        permissions: [PERMISSIONS.TEAMSPACE_DELETE],
        target: { type: 'teamspace', id: command.teamspaceId },
      }))
    ) {
      throw new ForbiddenException(
        'You do not have permission to archive this teamspace',
      );
    }

    // Archive = soft delete: every read path already filters deleted_at.
    teamspace.markAsDeleted(command.userId);
    await this.teamspaceRepo.save(teamspace);
    this.realtime.publish(
      workspaceRoom(teamspace.getWorkspaceId()),
      teamspaceChanged(teamspace.getId()),
    );
    await this.revalidateMembers(teamspace.getId(), teamspace.getWorkspaceId());
    await this.createActivityService.create({
      workspaceId: teamspace.getWorkspaceId(),
      entityType: ActivityEntityType.TEAMSPACE,
      entityId: teamspace.getId(),
      actorId: command.userId,
      action: ActivityAction.TEAMSPACE_ARCHIVED,
    });
  }

  private async revalidateMembers(
    teamspaceId: string,
    workspaceId: string,
  ): Promise<void> {
    const memberIds = new Set(
      (await this.memberRepo.findByTeamspaceId(teamspaceId)).map((member) =>
        member.getWorkspaceMemberId(),
      ),
    );
    const workspaceMembers =
      await this.workspaceMemberRepo.findByWorkspace(workspaceId);
    for (const member of workspaceMembers) {
      if (memberIds.has(member.getId())) {
        this.realtime.revalidateUser(member.getUserId());
      }
    }
  }
}
