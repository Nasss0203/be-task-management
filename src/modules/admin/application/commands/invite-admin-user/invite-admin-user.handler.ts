import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';
import { MailService } from 'src/modules/mail/application/services/mail.service';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminInvitationResponseDto } from '../../dto/response/admin-invitation.response.dto';
import type { AdminUserWriter } from '../../ports/admin-user-writer.port';
import {
  createAdminActivationToken,
  sendAdminInvitation,
  usernameFromEmail,
} from './admin-invitation';
import { InviteAdminUserCommand } from './invite-admin-user.command';

@Injectable()
export class InviteAdminUserHandler {
  private readonly logger = new Logger(InviteAdminUserHandler.name);

  constructor(
    @Inject(ADMIN_TYPES.ports.UserWriter)
    private readonly adminUserWriter: AdminUserWriter,
    private readonly mailService: MailService,
  ) {}

  async execute(
    command: InviteAdminUserCommand,
  ): Promise<AdminInvitationResponseDto> {
    if (command.systemRole === SystemRole.USER) {
      throw new BadRequestException('Only administrator roles can be invited');
    }

    const email = command.email.trim().toLowerCase();
    const token = createAdminActivationToken();
    const result = await this.adminUserWriter.inviteAdmin({
      email,
      username: usernameFromEmail(email),
      systemRole: command.systemRole,
      activationTokenHash: token.hash,
      activationExpiresAt: token.expiresAt,
      actor: { userId: command.actorUserId, ...command.client },
    });

    if (result.status === 'EMAIL_TAKEN') {
      throw new ConflictException({
        code: ErrorCode.USER_ALREADY_EXISTS,
        message: 'An account with this email already exists',
      });
    }

    const invitationSent = await sendAdminInvitation(
      this.mailService,
      result.user,
      token.raw,
      (error) =>
        this.logger.error(
          `Admin invitation email failed for user ${result.user.id}`,
          error instanceof Error ? error.stack : String(error),
        ),
    );

    return { ...result.user, invitationSent };
  }
}
