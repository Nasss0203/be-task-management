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
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';
import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import type { UnitOfWork } from 'src/shared/infrastructure/persistence/unit-of-work.interface';
import { type FindUserService } from 'src/modules/identity/application/ports/find-user.service.interface';
import { IDENTITY_TYPES } from 'src/modules/identity/identity.types';
import { MailService } from 'src/modules/mail/application/services/mail.service';
import {
  NotificationSenderType,
  NotificationSourceType,
  NotificationType,
} from 'src/modules/notifications/domain/entities/notification.entity';
import { type CreateNotificationService } from 'src/modules/notifications/application/ports/create-notification.service.port';
import { NOTIFICATION_TYPES } from 'src/modules/notifications/notifications.types';
import {
  CreateWorkspaceInviteDto,
  InviteRecipientDto,
  InviteRecipientType,
} from 'src/modules/workspace/application/dto/workspace-invite/create-workspace-invite.dto';
import { WorkspaceInviteResponseDto } from 'src/modules/workspace/application/dto/workspace-invite/response/workspace-invite.response.dto';
import {
  EMAIL_INVITE_LIFETIME_MS,
  WorkspaceInvite,
} from 'src/modules/workspace/domain/aggregates/workspace-invite/workspace-invite.aggregate';
import { WorkspaceInviteStatus } from 'src/modules/workspace/domain/enums/workspace-invite-status.enum';
import { WorkspaceRole } from 'src/modules/workspace/domain/enums/workspace-role.enum';
import type { WorkspaceInviteRepository } from 'src/modules/workspace/domain/repositories/workspace-invite.repository';
import type { WorkspaceMemberRepository } from 'src/modules/workspace/domain/repositories/workspace-member.repository';
import type { WorkspaceRepository } from 'src/modules/workspace/domain/repositories/workspace.repository';
import { WORKSPACE_TYPES } from 'src/modules/workspace/workspace.types';
import { InviteWorkspaceMemberCommand } from './invite-workspace-member.command';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  workspaceRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { workspaceChanged } from 'src/modules/workspace/application/realtime/workspace-realtime.events';

@Injectable()
export class InviteWorkspaceMemberHandler {
  private readonly logger = new Logger(InviteWorkspaceMemberHandler.name);

  constructor(
    @Inject(WORKSPACE_TYPES.repositories.WorkspaceInviteRepository)
    private readonly workspaceInviteRepository: WorkspaceInviteRepository,

    @Inject(WORKSPACE_TYPES.repositories.WorkspaceMemberRepository)
    private readonly workspaceMemberRepository: WorkspaceMemberRepository,

    @Inject(WORKSPACE_TYPES.repositories.WorkspaceRepository)
    private readonly workspaceRepository: WorkspaceRepository,

    @Inject(IDENTITY_TYPES.services.FindUserService)
    private readonly findUserService: FindUserService,

    @Inject(NOTIFICATION_TYPES.services.CreateNotificationService)
    private readonly createNotificationService: CreateNotificationService,

    private readonly mailService: MailService,

    @Inject(PERSISTENCE_TYPES.UnitOfWork)
    private readonly uow: UnitOfWork,

    @Inject(BILLING_TYPES.services.WorkspaceEntitlementPort)
    private readonly entitlements: WorkspaceEntitlementPort,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(
    command: InviteWorkspaceMemberCommand,
  ): Promise<WorkspaceInviteResponseDto[]> {
    const { workspaceId, invitedBy, dto } = command;

    if (!workspaceId) {
      throw new BadRequestException('workspaceId is required');
    }

    if (!invitedBy) {
      throw new BadRequestException('invitedBy is required');
    }

    if (!dto.role_name) {
      throw new BadRequestException('role_name is required');
    }

    await this.ensureCanInviteRole(workspaceId, invitedBy, dto.role_name);

    if (!dto.recipients || dto.recipients.length === 0) {
      throw new BadRequestException('recipients is required');
    }

    const [resolvedRecipients, workspace, members, inviterMember, inviterUser] =
      await Promise.all([
        this.resolveRecipients(dto.recipients),
        this.findWorkspaceForInviter(invitedBy, workspaceId),
        this.workspaceMemberRepository.findDetailsByWorkspace(workspaceId),
        this.workspaceMemberRepository.findDetailByWorkspaceAndUser(
          workspaceId,
          invitedBy,
        ),
        this.findUserService.findUserById(invitedBy),
      ]);

    const workspaceName = workspace.getName();
    const inviterName =
      inviterUser?.username?.trim() ||
      inviterUser?.email?.trim() ||
      'Một thành viên';
    const inviterEmail =
      inviterMember?.getEmail() ?? inviterUser?.email ?? null;
    const acceptUrlBase =
      process.env.FRONTEND_URL?.replace(/\/$/, '') ||
      process.env.CLIENT_URL?.replace(/\/$/, '');

    if (!acceptUrlBase) {
      throw new HttpException(
        'FRONTEND_URL config is missing',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    for (const recipient of resolvedRecipients) {
      const userId =
        recipient.user_id ??
        members.find((member) => member.hasEmail(recipient.email))?.getUserId();

      if (userId === invitedBy) {
        throw new BadRequestException('You cannot invite yourself');
      }

      if (userId) {
        const existingMember =
          await this.workspaceMemberRepository.findByWorkspaceAndUser(
            workspaceId,
            userId,
          );
        if (existingMember?.isMember()) {
          throw new ConflictException(
            `User ${recipient.email} is already a member of this workspace`,
          );
        }
      }

      const existingInvite =
        await this.workspaceInviteRepository.findByWorkspaceAndEmail(
          workspaceId,
          recipient.email,
        );
      if (
        existingInvite &&
        existingInvite.getStatus() === WorkspaceInviteStatus.PENDING &&
        existingInvite.getExpiresAt() > new Date()
      ) {
        throw new ConflictException(
          `A pending invite for ${recipient.email} already exists`,
        );
      }
    }

    const invites = await this.uow.runInTransaction(async (context) => {
      await this.entitlements.assertWithinLimit(
        workspaceId,
        BillingFeatureCode.MAX_MEMBERS,
        resolvedRecipients.length,
        context,
      );

      const created: WorkspaceInvite[] = [];

      for (const recipient of resolvedRecipients) {
        created.push(
          await this.createEmailInvite(
            workspaceId,
            invitedBy,
            dto,
            { user_id: recipient.user_id, email: recipient.email },
            context,
          ),
        );
      }

      this.realtime.publish(
        workspaceRoom(workspaceId),
        workspaceChanged(workspaceId),
      );

      return created;
    });

    const result: WorkspaceInviteResponseDto[] = [];

    for (const [index, recipient] of resolvedRecipients.entries()) {
      const invite = invites[index];

      if (recipient.user_id) {
        await this.createNotificationService.createNotification({
          receiverId: recipient.user_id,
          senderType: NotificationSenderType.USER,
          actorId: invitedBy,
          sourceType: NotificationSourceType.WORKSPACE,
          sourceId: workspaceId,
          workspaceId,
          type: NotificationType.WORKSPACE_INVITE,
          title: 'Workspace invitation',
          message: `${inviterName} invited you to join ${workspaceName}.`,
          actionUrl: `/invite/workspace?token=${invite.getToken()}`,
          metadata: {
            inviteId: invite.getId(),
            inviteToken: invite.getToken(),
            inviteStatus: invite.getStatus(),
            workspaceId,
            workspaceName,
            roleName: dto.role_name,
            invitedBy,
            inviterName,
            inviterEmail,
            email: recipient.email,
          },
        });
      }

      this.queueInviteEmail({
        to: recipient.email,
        workspaceName,
        inviterName,
        roleName: dto.role_name,
        acceptUrl: `${acceptUrlBase}/invite/workspace?token=${invite.getToken()}`,
      });

      result.push(WorkspaceInviteResponseDto.fromDomain(invite));
    }

    return result;
  }

  private async findWorkspaceForInviter(
    invitedBy: string,
    workspaceId: string,
  ) {
    const workspace = await this.workspaceRepository.findByUserIdAndWorkspaceId(
      invitedBy,
      workspaceId,
    );

    if (!workspace) {
      throw new HttpException('Workspace not found', HttpStatus.NOT_FOUND);
    }

    return workspace;
  }

  private async createEmailInvite(
    workspaceId: string,
    invitedBy: string,
    dto: CreateWorkspaceInviteDto,
    recipient: {
      user_id: string | null;
      email: string;
    },
    context: PersistenceContext,
  ) {
    if (!recipient.email || !recipient.email.trim()) {
      throw new BadRequestException('email is required');
    }

    return this.workspaceInviteRepository.save(
      WorkspaceInvite.createEmail({
        workspaceId,
        userId: recipient.user_id,
        email: recipient.email.trim().toLowerCase(),
        roleName: dto.role_name,
        invitedBy,
        expiresAt: new Date(Date.now() + EMAIL_INVITE_LIFETIME_MS),
      }),
      context,
    );
  }

  private queueInviteEmail(input: {
    to: string;
    workspaceName: string;
    inviterName: string;
    roleName: string;
    acceptUrl: string;
  }): void {
    void this.mailService.sendInviteMember(input).catch((error: unknown) => {
      const message =
        error instanceof Error ? error.message : 'Unknown mail transport error';

      this.logger.warn(`Workspace invite email failed: ${message}`);
    });
  }

  private async resolveRecipients(recipients: InviteRecipientDto[]): Promise<
    {
      user_id: string | null;
      email: string;
    }[]
  > {
    const map = new Map<
      string,
      {
        user_id: string | null;
        email: string;
      }
    >();

    for (const recipient of recipients) {
      const resolved = await this.resolveRecipient(recipient);

      map.set(resolved.email.toLowerCase(), resolved);
    }

    return Array.from(map.values());
  }

  private async resolveRecipient(recipient: InviteRecipientDto): Promise<{
    user_id: string | null;
    email: string;
  }> {
    if (recipient.type === InviteRecipientType.USER) {
      if (!recipient.user_id) {
        throw new BadRequestException('user_id is required');
      }

      const user = await this.findUserService.findUserById(recipient.user_id);

      if (!user) {
        throw new NotFoundException('User not found');
      }

      return {
        user_id: user.id,
        email: user.email.trim().toLowerCase(),
      };
    }

    if (recipient.type === InviteRecipientType.EMAIL) {
      if (!recipient.email) {
        throw new BadRequestException('email is required');
      }

      return {
        user_id: null,
        email: recipient.email.trim().toLowerCase(),
      };
    }

    throw new BadRequestException('Invalid recipient type');
  }

  private async ensureCanInviteRole(
    workspaceId: string,
    invitedBy: string,
    roleName: WorkspaceRole,
  ): Promise<void> {
    if (![WorkspaceRole.OWNER].includes(roleName)) return;

    const inviterMember =
      await this.workspaceMemberRepository.findByWorkspaceAndUser(
        workspaceId,
        invitedBy,
      );

    if (!inviterMember || inviterMember.getRole() !== WorkspaceRole.OWNER) {
      throw new ForbiddenException(
        'Only workspace owner can invite owner or admin members',
      );
    }
  }
}
