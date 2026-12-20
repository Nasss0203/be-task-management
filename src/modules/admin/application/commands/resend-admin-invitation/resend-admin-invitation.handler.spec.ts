import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';

import type {
  AdminUserWriter,
  RenewAdminInvitationInput,
} from '../../ports/admin-user-writer.port';
import { adminActivationUrl } from '../invite-admin-user/admin-invitation';
import { ResendAdminInvitationCommand } from './resend-admin-invitation.command';
import { ResendAdminInvitationHandler } from './resend-admin-invitation.handler';

type MailInput = { to: string; accountEmail: string; activationUrl: string };

describe('ResendAdminInvitationHandler', () => {
  const user = {
    id: 'user-2',
    email: 'new.admin@admin.taskmanly.app',
    contactEmail: 'new.admin@example.test',
    username: 'new.admin',
    systemRole: SystemRole.SYSTEM_ADMIN,
    activationExpiresAt: new Date('2026-12-20T00:00:00Z'),
  };

  const setup = (result: unknown) => {
    const renewAdminInvitation = jest.fn().mockResolvedValue(result);
    const sendSystemAdminInvitation = jest.fn().mockResolvedValue(undefined);
    const handler = new ResendAdminInvitationHandler(
      { renewAdminInvitation } as unknown as AdminUserWriter,
      { sendSystemAdminInvitation } as never,
    );
    return { handler, renewAdminInvitation, sendSystemAdminInvitation };
  };

  const resend = (handler: ResendAdminInvitationHandler) =>
    handler.execute(new ResendAdminInvitationCommand('actor-1', 'user-2'));

  it('stores a new token hash and mails the matching raw token', async () => {
    const { handler, renewAdminInvitation, sendSystemAdminInvitation } = setup({
      status: 'RENEWED',
      user,
    });

    await expect(resend(handler)).resolves.toMatchObject({
      id: 'user-2',
      invitationSent: true,
    });

    const { activationTokenHash } = (
      renewAdminInvitation.mock.calls as [[RenewAdminInvitationInput]]
    )[0][0];
    const mail = (sendSystemAdminInvitation.mock.calls as [[MailInput]])[0][0];
    expect(mail).toMatchObject({
      to: user.contactEmail,
      accountEmail: user.email,
    });
    const rawToken = new URL(mail.activationUrl).searchParams.get('token');
    expect(crypto.createHash('sha256').update(rawToken!).digest('hex')).toBe(
      activationTokenHash,
    );
    expect(mail.activationUrl).toBe(adminActivationUrl(rawToken!));
  });

  it.each([
    ['NOT_FOUND', NotFoundException],
    ['NOT_PENDING', BadRequestException],
  ])('maps %s to an error without sending mail', async (status, error) => {
    const { handler, sendSystemAdminInvitation } = setup({ status });

    await expect(resend(handler)).rejects.toThrow(error);
    expect(sendSystemAdminInvitation).not.toHaveBeenCalled();
  });
});
