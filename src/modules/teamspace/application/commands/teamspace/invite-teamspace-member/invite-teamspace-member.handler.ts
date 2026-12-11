import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';
import { TeamspacePermissionPolicy } from 'src/modules/permission/domain/policies/teamspace-permission.policy';
import { TeamspaceInvitationResponseDto } from 'src/modules/teamspace/application/dto/teamspace/response/teamspace-invitation.response.dto';
import { TEAMSPACE_INVITATION_LIFETIME_MS } from 'src/modules/teamspace/application/services/teamspace-invitation-policy';
import { rethrowInvitationPendingUniqueConflict } from 'src/modules/teamspace/application/services/teamspace-invitation-unique-conflict';
import { TeamspaceInvitation } from 'src/modules/teamspace/domain/entities/teamspace-invitation.entity';
import { TeamspaceInvitationStatus } from 'src/modules/teamspace/domain/enums/teamspace-invitation-status.enum';
import type { TeamspaceInvitationRepository } from 'src/modules/teamspace/domain/repositories/teamspace-invitation.repository';
import type { TeamspaceMemberRepository } from 'src/modules/teamspace/domain/repositories/teamspace-member.repository';
import type { TeamspaceRepository } from 'src/modules/teamspace/domain/repositories/teamspace.repository';
import { TEAMSPACE_TYPES } from 'src/modules/teamspace/teamspace.types';
import type { WorkspaceMemberRepository } from 'src/modules/workspace/domain/repositories/workspace-member.repository';
import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import {
  TEAMSPACE_INVITATION_DELIVERY_OUTBOX,
  type TeamspaceInvitationDeliveryOutbox,
} from 'src/shared/infrastructure/outbox/teamspace-invitation-delivery.port';
import type { TeamspaceMembershipLock } from '../../../ports/teamspace-membership-lock.port';
import { InviteTeamspaceMemberCommand } from './invite-teamspace-member.command';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { teamspaceChanged } from 'src/modules/teamspace/application/realtime/teamspace-realtime.events';

@Injectable()
export class InviteTeamspaceMemberHandler {
  constructor(
    @Inject(TEAMSPACE_TYPES.repositories.TeamspaceRepository)
    private readonly teamspaceRepo: TeamspaceRepository,
    @Inject(TEAMSPACE_TYPES.repositories.TeamspaceMemberRepository)
    private readonly memberRepo: TeamspaceMemberRepository,
    @Inject(TEAMSPACE_TYPES.repositories.TeamspaceInvitationRepository)
    private readonly invitationRepo: TeamspaceInvitationRepository,
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceMemberRepository)
    private readonly workspaceMemberRepo: WorkspaceMemberRepository,
    @Inject(TEAMSPACE_TYPES.ports.TeamspaceMembershipLock)
    private readonly membershipLock: TeamspaceMembershipLock,
    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
    private readonly authorizationService: AuthorizationService,
    @Inject(TEAMSPACE_INVITATION_DELIVERY_OUTBOX)
    private readonly deliveryOutbox: TeamspaceInvitationDeliveryOutbox,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(
    command: InviteTeamspaceMemberCommand,
  ): Promise<TeamspaceInvitationResponseDto> {
    if (!(await this.teamspaceRepo.findById(command.teamspaceId))) {
      throw new NotFoundException('Teamspace not found');
    }
    if (
      !(await this.authorizationService.authorize({
        userId: command.userId,
        permissions: [PERMISSIONS.TEAMSPACE_MEMBER_ADD],
        target: { type: 'teamspace', id: command.teamspaceId },
      }))
    ) {
      throw new ForbiddenException(
        'You do not have permission to invite teamspace members',
      );
    }

    let invitation: TeamspaceInvitation;
    try {
      invitation = await this.uow.runInTransaction(async (context) => {
        await this.membershipLock.lockForMembershipChange(
          command.workspaceMemberId,
          command.teamspaceId,
          command.userId,
          context,
        );

        const teamspace = await this.teamspaceRepo.findById(
          command.teamspaceId,
          context,
        );
        if (!teamspace) throw new NotFoundException('Teamspace not found');

        const actor = await this.workspaceMemberRepo.findByWorkspaceAndUser(
          teamspace.getWorkspaceId(),
          command.userId,
          context,
        );
        const actorTeamspaceMember = actor
          ? await this.memberRepo.findByTeamspaceAndWorkspaceMember(
              command.teamspaceId,
              actor.getId(),
              context,
            )
          : null;
        const actorRole = actorTeamspaceMember?.getRoleName();
        if (
          !actor ||
          actor.isGuest() ||
          !actorRole ||
          !TeamspacePermissionPolicy.hasPermission(
            actorRole,
            PERMISSIONS.TEAMSPACE_MEMBER_ADD,
          )
        ) {
          throw new ForbiddenException(
            'You do not have permission to invite teamspace members',
          );
        }

        const target = await this.workspaceMemberRepo.findById(
          command.workspaceMemberId,
          context,
        );
        if (!target || target.getWorkspaceId() !== teamspace.getWorkspaceId()) {
          throw new NotFoundException('Workspace member not found');
        }
        if (target.isGuest()) {
          throw new ForbiddenException(
            'Guest memberships cannot be invited to a teamspace',
          );
        }
        if (
          await this.memberRepo.exists(
            command.teamspaceId,
            target.getId(),
            context,
          )
        ) {
          throw new ConflictException(
            'Workspace member already belongs to teamspace',
          );
        }

        const pending =
          await this.invitationRepo.findPendingByTeamspaceAndWorkspaceMemberForUpdate(
            command.teamspaceId,
            target.getId(),
            context,
          );
        const now = new Date();
        if (pending) {
          if (
            pending.getEffectiveStatus(now) ===
            TeamspaceInvitationStatus.PENDING
          ) {
            throw new ConflictException(
              'A pending teamspace invitation already exists',
            );
          }
          pending.expire(now);
          await this.invitationRepo.save(pending, context);
        }

        const created = await this.invitationRepo.save(
          TeamspaceInvitation.create({
            teamspaceId: command.teamspaceId,
            workspaceMemberId: target.getId(),
            invitedBy: command.userId,
            expiresAt: new Date(
              now.getTime() + TEAMSPACE_INVITATION_LIFETIME_MS,
            ),
          }),
          context,
        );
        this.realtime.publish(
          workspaceRoom(teamspace.getWorkspaceId()),
          teamspaceChanged(teamspace.getId()),
        );
        await this.deliveryOutbox.enqueue(created.getId(), context);
        return created;
      });
    } catch (error) {
      rethrowInvitationPendingUniqueConflict(error);
    }

    return TeamspaceInvitationResponseDto.fromDomain(invitation);
  }
}
