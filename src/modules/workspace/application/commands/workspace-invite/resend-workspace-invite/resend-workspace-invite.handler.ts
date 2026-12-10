import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { BILLING_TYPES } from 'src/modules/billing/billing.types';
import type { WorkspaceEntitlementPort } from 'src/modules/billing/application/ports/workspace-entitlement.port';
import { BillingFeatureCode } from 'src/modules/billing/domain/constants/billing-feature-code.constant';
import { type FindUserService } from 'src/modules/identity/application/ports/find-user.service.interface';
import { IDENTITY_TYPES } from 'src/modules/identity/identity.types';
import { MailService } from 'src/modules/mail/application/services/mail.service';
import { WorkspaceInviteResponseDto } from 'src/modules/workspace/application/dto/workspace-invite/response/workspace-invite.response.dto';
import {
  EMAIL_INVITE_LIFETIME_MS,
  WorkspaceInvite,
} from 'src/modules/workspace/domain/aggregates/workspace-invite/workspace-invite.aggregate';
import { WorkspaceInviteStatus } from 'src/modules/workspace/domain/enums/workspace-invite-status.enum';
import { WorkspaceInviteType } from 'src/modules/workspace/domain/enums/workspace-invite-type.enum';
import { WorkspaceRole } from 'src/modules/workspace/domain/enums/workspace-role.enum';
import type { WorkspaceInviteRepository } from 'src/modules/workspace/domain/repositories/workspace-invite.repository';
import type { WorkspaceMemberRepository } from 'src/modules/workspace/domain/repositories/workspace-member.repository';
import type { WorkspaceRepository } from 'src/modules/workspace/domain/repositories/workspace.repository';
import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import { ResendWorkspaceInviteCommand } from './resend-workspace-invite.command';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { workspaceChanged } from 'src/modules/workspace/application/realtime/workspace-realtime.events';

@Injectable()
export class ResendWorkspaceInviteHandler {
  private readonly logger = new Logger(ResendWorkspaceInviteHandler.name);

  constructor(
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceInviteRepository)
    private readonly workspaceInviteRepository: WorkspaceInviteRepository,

    @Inject(WORKSPACE_TYPES.repositories.WorkspaceMemberRepository)
    private readonly workspaceMemberRepository: WorkspaceMemberRepository,

    @Inject(WORKSPACE_TYPES.repositories.WorkspaceRepository)
    private readonly workspaceRepository: WorkspaceRepository,

    @Inject(IDENTITY_TYPES.services.FindUserService)
    private readonly findUserService: FindUserService,

    private readonly mailService: MailService,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,

    @Inject(BILLING_TYPES.services.WorkspaceEntitlementPort)
    private readonly entitlements: WorkspaceEntitlementPort,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(
    command: ResendWorkspaceInviteCommand,
  ): Promise<WorkspaceInviteResponseDto> {
    const initial = this.requireResendable(
      await this.workspaceInviteRepository.findById(command.inviteId),
      command.workspaceId,
    );

    const inviterMember =
      await this.workspaceMemberRepository.findByWorkspaceAndUser(
        command.workspaceId,
        command.resentBy,
      );
    if (!inviterMember || inviterMember.getRole() !== WorkspaceRole.OWNER) {
      throw new ForbiddenException('Only owner or admin can resend an invite');
    }

    const acceptUrlBase =
      process.env.FRONTEND_URL?.replace(/\/$/, '') ||
      process.env.CLIENT_URL?.replace(/\/$/, '');
    if (!acceptUrlBase) {
      throw new HttpException(
        'FRONTEND_URL config is missing',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    const workspace = await this.workspaceRepository.findByUserIdAndWorkspaceId(
      command.resentBy,
      command.workspaceId,
    );
    if (!workspace) throw new NotFoundException('Workspace not found');

    const inviterUser = await this.findUserService.findUserById(
      command.resentBy,
    );
    const inviterName =
      inviterUser?.username?.trim() ||
      inviterUser?.email?.trim() ||
      'Một thành viên';

    const now = new Date();
    const invite = await this.uow.runInTransaction(async (context) => {
      const holdsSeat =
        initial.getStatus() === WorkspaceInviteStatus.PENDING &&
        initial.getExpiresAt() > now;

      await this.entitlements.assertWithinLimit(
        command.workspaceId,
        BillingFeatureCode.MAX_MEMBERS,
        holdsSeat ? 0 : 1,
        context,
      );

      const current = this.requireResendable(
        await this.workspaceInviteRepository.findByIdForUpdate(
          command.inviteId,
          context,
        ),
        command.workspaceId,
      );
      const email = current.getEmail()!.trim().toLowerCase();

      const members =
        await this.workspaceMemberRepository.findDetailsByWorkspace(
          command.workspaceId,
          context,
        );
      if (members.some((member) => member.hasEmail(email))) {
        throw new ConflictException(
          `User ${email} is already a member of this workspace`,
        );
      }

      const pendingInvites =
        await this.workspaceInviteRepository.findPendingByWorkspaceId(
          command.workspaceId,
          context,
        );
      if (
        pendingInvites.some(
          (pending) =>
            pending.getId() !== current.getId() &&
            pending.getEmail()?.trim().toLowerCase() === email,
        )
      ) {
        throw new ConflictException(
          `A pending invite for ${email} already exists`,
        );
      }

      current.renew(new Date(now.getTime() + EMAIL_INVITE_LIFETIME_MS));

      this.realtime.publish(
        workspaceRoom(command.workspaceId),
        workspaceChanged(command.workspaceId),
      );

      return this.workspaceInviteRepository.save(current, context);
    });

    void this.mailService
      .sendInviteMember({
        to: invite.getEmail()!,
        workspaceName: workspace.getName(),
        inviterName,
        roleName: invite.getRoleName(),
        acceptUrl: `${acceptUrlBase}/invite/workspace?token=${invite.getToken()}`,
      })
      .catch((err) => {
        this.logger.warn(`Failed to resend invite: ${err.message}`);
      });

    return WorkspaceInviteResponseDto.fromDomain(invite);
  }

  private requireResendable(
    invite: WorkspaceInvite | null,
    workspaceId: string,
  ): WorkspaceInvite {
    if (!invite || invite.getWorkspaceId() !== workspaceId) {
      throw new NotFoundException('Workspace invite not found');
    }

    if (invite.getType() !== WorkspaceInviteType.EMAIL) {
      throw new BadRequestException('Can only resend EMAIL invites');
    }

    if (
      invite.getStatus() !== WorkspaceInviteStatus.PENDING &&
      invite.getStatus() !== WorkspaceInviteStatus.EXPIRED
    ) {
      throw new BadRequestException(
        'Can only resend pending or expired invites',
      );
    }

    return invite;
  }
}
