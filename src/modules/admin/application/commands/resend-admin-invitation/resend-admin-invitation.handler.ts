import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { MailService } from 'src/modules/mail/application/services/mail.service';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminInvitationResponseDto } from '../../dto/response/admin-invitation.response.dto';
import type { AdminUserWriter } from '../../ports/admin-user-writer.port';
import {
  createAdminActivationToken,
  sendAdminInvitation,
} from '../invite-admin-user/admin-invitation';
import { ResendAdminInvitationCommand } from './resend-admin-invitation.command';

@Injectable()
export class ResendAdminInvitationHandler {
  private readonly logger = new Logger(ResendAdminInvitationHandler.name);

  constructor(
    @Inject(ADMIN_TYPES.ports.UserWriter)
    private readonly adminUserWriter: AdminUserWriter,
    private readonly mailService: MailService,
  ) {}

  async execute(
    command: ResendAdminInvitationCommand,
  ): Promise<AdminInvitationResponseDto> {
    const token = createAdminActivationToken();
    const result = await this.adminUserWriter.renewAdminInvitation({
      userId: command.targetUserId,
      activationTokenHash: token.hash,
      activationExpiresAt: token.expiresAt,
      actor: { userId: command.actorUserId, ...command.client },
    });

    if (result.status === 'NOT_FOUND') {
      throw new NotFoundException('User not found');
    }

    if (result.status === 'NOT_PENDING') {
      throw new BadRequestException(
        'This account has no pending administrator invitation',
      );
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
