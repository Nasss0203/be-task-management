import { ACTIVITY_TYPES } from 'src/modules/activity/activity.types';
import { type CreateActivityService } from 'src/modules/activity/application/ports/create-activity.service.port';
import {
  ActivityAction,
  ActivityEntityType,
} from 'src/modules/activity/domain/entities/activity.entity';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BILLING_TYPES } from 'src/modules/billing/billing.types';
import type { WorkspaceEntitlementPort } from 'src/modules/billing/application/ports/workspace-entitlement.port';
import { BillingFeatureCode } from 'src/modules/billing/domain/constants/billing-feature-code.constant';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import { type UpdateNotificationService } from 'src/modules/notifications/application/ports/update-notification.service.port';
import { NOTIFICATION_TYPES } from 'src/modules/notifications/notifications.types';
import { type FindUserService } from 'src/modules/identity/application/ports/find-user.service.interface';
import { IDENTITY_TYPES } from 'src/modules/identity/identity.types';
import { WorkspaceInviteResponseDto } from 'src/modules/workspace/application/dto/workspace-invite/response/workspace-invite.response.dto';
import { WorkspaceInvite } from 'src/modules/workspace/domain/aggregates/workspace-invite/workspace-invite.aggregate';
import { WorkspaceMember } from 'src/modules/workspace/domain/aggregates/workspace-member/workspace-member.aggregate';
import { WorkspaceInviteStatus } from 'src/modules/workspace/domain/enums/workspace-invite-status.enum';
import { WorkspaceInviteType } from 'src/modules/workspace/domain/enums/workspace-invite-type.enum';
import type { WorkspaceInviteRepository } from 'src/modules/workspace/domain/repositories/workspace-invite.repository';
import type { WorkspaceMemberRepository } from 'src/modules/workspace/domain/repositories/workspace-member.repository';
import type { WorkspaceRepository } from 'src/modules/workspace/domain/repositories/workspace.repository';
import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import { AcceptWorkspaceInviteCommand } from './accept-workspace-invite.command';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { workspaceChanged } from 'src/modules/workspace/application/realtime/workspace-realtime.events';

@Injectable()
export class AcceptWorkspaceInviteHandler {
  constructor(
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceInviteRepository)
    private readonly workspaceInviteRepository: WorkspaceInviteRepository,

    @Inject(WORKSPACE_TYPES.repositories.WorkspaceMemberRepository)
    private readonly workspaceMemberRepository: WorkspaceMemberRepository,

    @Inject(IDENTITY_TYPES.services.FindUserService)
    private readonly findUserService: FindUserService,

    @Inject(NOTIFICATION_TYPES.services.UpdateNotificationService)
    private readonly updateNotificationService: UpdateNotificationService,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,
    @Inject(ACTIVITY_TYPES.services.CreateActivityService)
    private readonly createActivityService: CreateActivityService,
    @Inject(BILLING_TYPES.services.WorkspaceEntitlementPort)
    private readonly entitlements: WorkspaceEntitlementPort,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceRepository)
    private readonly workspaceRepository: WorkspaceRepository,
  ) {}

  async execute(
    command: AcceptWorkspaceInviteCommand,
  ): Promise<WorkspaceInviteResponseDto> {
    const token = command.token?.trim();

    if (!token) {
      throw new BadRequestException('token is required');
    }

    if (!command.userId) {
      throw new BadRequestException('userId is required');
    }

    const invite = await this.workspaceInviteRepository.findByToken(token);

    if (!invite) {
      throw new NotFoundException('Workspace invite not found');
    }

    this.ensureInviteIsPendingUsable(invite);

    const user = await this.findUserService.findUserById(command.userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const existingMember =
      await this.workspaceMemberRepository.findByWorkspaceAndUser(
        invite.getWorkspaceId(),
        user.id,
      );
    if (existingMember?.isMember()) {
      throw new BadRequestException(
        'You are already a member of this workspace',
      );
    }

    this.ensureInviteCanBeAccepted(invite, command, user.id);

    const acceptedInvite = await this.uow.runInTransaction(async (manager) => {
      const transactionalInvite =
        await this.workspaceInviteRepository.findByToken(token, manager);

      if (!transactionalInvite) {
        throw new NotFoundException('Workspace invite not found');
      }

      this.ensureInviteCanBeAccepted(transactionalInvite, command, user.id);

      if (
        !(await this.workspaceRepository.findById(
          transactionalInvite.getWorkspaceId(),
          manager,
        ))
      ) {
        throw new NotFoundException('Workspace not found');
      }

      const transactionalMembership =
        await this.workspaceMemberRepository.findByWorkspaceAndUser(
          transactionalInvite.getWorkspaceId(),
          user.id,
          manager,
        );

      if (transactionalMembership?.isMember()) {
        throw new BadRequestException(
          'You are already a member of this workspace',
        );
      }

      await this.entitlements.assertWithinLimit(
        transactionalInvite.getWorkspaceId(),
        BillingFeatureCode.MAX_MEMBERS,
        transactionalInvite.getType() === WorkspaceInviteType.EMAIL ? 0 : 1,
        manager,
      );

      if (transactionalMembership) {
        transactionalMembership.promoteToMember(
          transactionalInvite.getRoleName(),
        );
        await this.workspaceMemberRepository.save(
          transactionalMembership,
          manager,
        );
      } else {
        await this.workspaceMemberRepository.save(
          WorkspaceMember.createMember({
            workspaceId: transactionalInvite.getWorkspaceId(),
            userId: user.id,
            role: transactionalInvite.getRoleName(),
          }),
          manager,
        );
      }

      await this.createActivityService.create(
        {
          workspaceId: transactionalInvite.getWorkspaceId(),
          entityType: ActivityEntityType.WORKSPACE,
          entityId: transactionalInvite.getWorkspaceId(),
          actorId: user.id,
          action: ActivityAction.WORKSPACE_MEMBER_JOINED,
          metadata: {
            userId: user.id,
            roleName: transactionalInvite.getRoleName(),
            inviteId: transactionalInvite.getId(),
          },
        },
        manager,
      );

      transactionalInvite.accept(user.id, new Date());

      const accepted = await this.workspaceInviteRepository.save(
        transactionalInvite,
        manager,
      );

      await this.updateNotificationService.updateInviteNotificationStatus(
        {
          inviteId: accepted.getId(),
          inviteStatus: accepted.getStatus(),
        },
        manager,
      );

      this.realtime.publish(
        workspaceRoom(accepted.getWorkspaceId()),
        workspaceChanged(accepted.getWorkspaceId()),
      );

      return accepted;
    });

    return WorkspaceInviteResponseDto.fromDomain(acceptedInvite);
  }

  private ensureInviteCanBeAccepted(
    invite: WorkspaceInvite,
    command: AcceptWorkspaceInviteCommand,
    userId: string,
  ): void {
    this.ensureInviteIsPendingUsable(invite);

    if (invite.getType() === WorkspaceInviteType.EMAIL) {
      if (!command.email || !command.email.trim()) {
        throw new BadRequestException('email is required');
      }

      const email = invite.getEmail();

      if (!email) {
        throw new BadRequestException('Invite email is missing');
      }

      const inviteEmail = email.trim().toLowerCase();
      const currentUserEmail = command.email.trim().toLowerCase();

      if (inviteEmail !== currentUserEmail) {
        throw new ForbiddenException(
          'This invite does not belong to the current account',
        );
      }

      const inviteUserId = invite.getUserId();

      if (inviteUserId && inviteUserId !== userId) {
        throw new ForbiddenException(
          'This invite does not belong to the current user',
        );
      }
    }
  }

  private ensureInviteIsPendingUsable(invite: WorkspaceInvite): void {
    if (invite.getStatus() !== WorkspaceInviteStatus.PENDING) {
      throw new BadRequestException('Workspace invite is no longer valid');
    }

    if (invite.getExpiresAt() && invite.getExpiresAt() < new Date()) {
      throw new BadRequestException('Workspace invite has expired');
    }

    const maxUses = invite.getMaxUses();

    if (maxUses && invite.getUsedCount() >= maxUses) {
      throw new BadRequestException('Workspace invite usage limit reached');
    }
  }
}
