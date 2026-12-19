import { BadRequestException, ConflictException } from '@nestjs/common';
import * as crypto from 'crypto';
import { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';

import type {
  AdminUserWriter,
  InviteAdminUserInput,
} from '../../ports/admin-user-writer.port';
import { ADMIN_INVITATION_TTL_MS, usernameFromEmail } from './admin-invitation';
import { InviteAdminUserCommand } from './invite-admin-user.command';
import { InviteAdminUserHandler } from './invite-admin-user.handler';

type MailInput = { to: string; accountEmail: string; activationUrl: string };

describe('InviteAdminUserHandler', () => {
  const invitedUser = {
    id: 'user-2',
    email: 'new.admin@example.test',
    username: 'new.admin',
    systemRole: SystemRole.SYSTEM_ADMIN,
    activationExpiresAt: new Date('2026-12-20T00:00:00Z'),
  };

  const setup = () => {
    const inviteAdmin = jest
      .fn()
      .mockResolvedValue({ status: 'INVITED', user: invitedUser });
    const sendSystemAdminInvitation = jest.fn().mockResolvedValue(undefined);
    const handler = new InviteAdminUserHandler(
      { inviteAdmin } as unknown as AdminUserWriter,
      { sendSystemAdminInvitation } as never,
    );
    return { handler, inviteAdmin, sendSystemAdminInvitation };
  };

  const invite = (
    handler: InviteAdminUserHandler,
    email = '  New.Admin@Example.test ',
    role = SystemRole.SYSTEM_ADMIN,
  ) =>
    handler.execute(
      new InviteAdminUserCommand('actor-1', email, role, {
        ipAddress: '203.0.113.5',
      }),
    );

  it('creates the account with a hashed token valid for 72 hours and mails the raw token', async () => {
    const { handler, inviteAdmin, sendSystemAdminInvitation } = setup();
    const before = Date.now();

    await expect(invite(handler)).resolves.toEqual({
      ...invitedUser,
      invitationSent: true,
    });

    const input = (inviteAdmin.mock.calls as [[InviteAdminUserInput]])[0][0];
    expect(input).toMatchObject({
      email: 'new.admin@example.test',
      username: 'new.admin',
      systemRole: SystemRole.SYSTEM_ADMIN,
      actor: { userId: 'actor-1', ipAddress: '203.0.113.5' },
    });
    const expiresIn = input.activationExpiresAt.getTime() - before;
    expect(expiresIn).toBeGreaterThanOrEqual(ADMIN_INVITATION_TTL_MS - 1000);
    expect(expiresIn).toBeLessThanOrEqual(ADMIN_INVITATION_TTL_MS + 1000);

    const mail = (sendSystemAdminInvitation.mock.calls as [[MailInput]])[0][0];
    const rawToken = new URL(mail.activationUrl).searchParams.get('token');
    expect(mail).toMatchObject({
      to: invitedUser.email,
      accountEmail: invitedUser.email,
    });
    expect(new URL(mail.activationUrl).pathname).toBe('/activate-admin');
    expect(rawToken).not.toBe(input.activationTokenHash);
    expect(crypto.createHash('sha256').update(rawToken!).digest('hex')).toBe(
      input.activationTokenHash,
    );
  });

  it('rejects an email that already has an account without sending mail', async () => {
    const { handler, inviteAdmin, sendSystemAdminInvitation } = setup();
    inviteAdmin.mockResolvedValue({ status: 'EMAIL_TAKEN' });

    const error = await invite(handler).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      code: 'USER_ALREADY_EXISTS',
    });
    expect(sendSystemAdminInvitation).not.toHaveBeenCalled();
  });

  it('refuses to invite a plain user role', async () => {
    const { handler, inviteAdmin } = setup();

    await expect(
      invite(handler, 'someone@example.test', SystemRole.USER),
    ).rejects.toThrow(BadRequestException);
    expect(inviteAdmin).not.toHaveBeenCalled();
  });

  it('keeps the account and reports when the email could not be sent', async () => {
    const { handler, sendSystemAdminInvitation } = setup();
    sendSystemAdminInvitation.mockRejectedValue(new Error('smtp down'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(invite(handler)).resolves.toMatchObject({
      id: 'user-2',
      invitationSent: false,
    });
  });
});

describe('usernameFromEmail', () => {
  it.each([
    ['Jane.Doe+ops@example.test', 'jane.doeops'],
    ['a@example.test', 'admin'],
    ['quản_trị@example.test', 'quntr'],
  ])('turns %s into %s', (email, username) => {
    expect(usernameFromEmail(email)).toBe(username);
  });
});
