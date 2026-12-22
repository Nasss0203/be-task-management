import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ActivityAction } from 'src/modules/activity/domain/entities/activity.entity';
import { BillingFeatureCode } from 'src/modules/billing/domain/constants/billing-feature-code.constant';
import { InviteRecipientType } from 'src/modules/workspace/application/dto/workspace-invite/create-workspace-invite.dto';
import {
  EMAIL_INVITE_LIFETIME_MS,
  WorkspaceInvite,
} from 'src/modules/workspace/domain/aggregates/workspace-invite/workspace-invite.aggregate';
import {
  WorkspaceMember,
  WorkspaceMemberDetail,
} from 'src/modules/workspace/domain/aggregates/workspace-member/workspace-member.aggregate';
import { WorkspaceInviteStatus } from 'src/modules/workspace/domain/enums/workspace-invite-status.enum';
import { WorkspaceInviteType } from 'src/modules/workspace/domain/enums/workspace-invite-type.enum';
import { WorkspaceMembershipType } from 'src/modules/workspace/domain/enums/workspace-membership-type.enum';
import { WorkspaceRole } from 'src/modules/workspace/domain/enums/workspace-role.enum';
import { AcceptWorkspaceInviteCommand } from './accept-workspace-invite/accept-workspace-invite.command';
import { AcceptWorkspaceInviteHandler } from './accept-workspace-invite/accept-workspace-invite.handler';
import { CreateWorkspaceInviteLinkCommand } from './create-workspace-invite-link/create-workspace-invite-link.command';
import { CreateWorkspaceInviteLinkHandler } from './create-workspace-invite-link/create-workspace-invite-link.handler';
import { DeclineWorkspaceInviteCommand } from './decline-workspace-invite/decline-workspace-invite.command';
import { DeclineWorkspaceInviteHandler } from './decline-workspace-invite/decline-workspace-invite.handler';
import { InviteWorkspaceMemberCommand } from './invite-workspace-member/invite-workspace-member.command';
import { InviteWorkspaceMemberHandler } from './invite-workspace-member/invite-workspace-member.handler';
import { ResendWorkspaceInviteCommand } from './resend-workspace-invite/resend-workspace-invite.command';
import { ResendWorkspaceInviteHandler } from './resend-workspace-invite/resend-workspace-invite.handler';
import { RevokeWorkspaceInviteCommand } from './revoke-workspace-invite/revoke-workspace-invite.command';
import { RevokeWorkspaceInviteHandler } from './revoke-workspace-invite/revoke-workspace-invite.handler';

const WORKSPACE = 'workspace-1';
const OWNER = 'owner-1';
const GUEST = 'guest-1';
const GUEST_EMAIL = 'guest@example.com';
const context = { transaction: true };

const member = (userId: string, role = WorkspaceRole.MEMBER) =>
  WorkspaceMember.createMember({ workspaceId: WORKSPACE, userId, role });

const detail = (userId: string, email: string) =>
  WorkspaceMemberDetail.restore({
    id: `detail-${userId}`,
    workspaceId: WORKSPACE,
    userId,
    fullName: userId,
    email,
    membershipType: WorkspaceMembershipType.MEMBER,
    role: WorkspaceRole.MEMBER,
    joinedAt: new Date(),
  });

type InviteOverrides = {
  id?: string;
  workspaceId?: string;
  type?: WorkspaceInviteType;
  status?: WorkspaceInviteStatus;
  email?: string | null;
  userId?: string | null;
  expiresAt?: Date;
  maxUses?: number | null;
  usedCount?: number;
};

const createInvite = (overrides: InviteOverrides = {}) =>
  WorkspaceInvite.create({
    workspaceId: WORKSPACE,
    type: WorkspaceInviteType.EMAIL,
    email: GUEST_EMAIL,
    roleName: WorkspaceRole.MEMBER,
    invitedBy: OWNER,
    expiresAt: new Date(Date.now() + 60_000),
    maxUses: 1,
    ...overrides,
  });

const expired = () => new Date(Date.now() - 60_000);

function setup(invite: WorkspaceInvite | null = null) {
  const invites = {
    findById: jest.fn().mockResolvedValue(invite),
    findByIdForUpdate: jest.fn().mockResolvedValue(invite),
    findByToken: jest.fn().mockResolvedValue(invite),
    findByWorkspaceAndEmail: jest.fn().mockResolvedValue(null),
    findPendingByWorkspaceId: jest.fn().mockResolvedValue([]),
    save: jest.fn((value: WorkspaceInvite) => Promise.resolve(value)),
  };
  const memberships = new Map<string, WorkspaceMember>([
    [OWNER, member(OWNER, WorkspaceRole.OWNER)],
  ]);
  const members = {
    findByWorkspaceAndUser: jest.fn((_workspaceId: string, userId: string) =>
      Promise.resolve(memberships.get(userId) ?? null),
    ),
    findDetailByWorkspaceAndUser: jest
      .fn()
      .mockResolvedValue(detail(OWNER, 'owner@example.com')),
    findDetailsByWorkspace: jest
      .fn()
      .mockResolvedValue([detail(OWNER, 'Owner@Example.com')]),
    save: jest.fn((value: WorkspaceMember) => Promise.resolve(value)),
  };
  const workspaces = {
    findById: jest.fn().mockResolvedValue({}),
    findByUserIdAndWorkspaceId: jest
      .fn()
      .mockResolvedValue({ getName: () => 'Team' }),
  };
  const users = {
    findUserById: jest.fn((id: string) =>
      Promise.resolve({
        id,
        username: `name-${id}`,
        email: `${id}@Example.com`,
      }),
    ),
  };
  const notifications = {
    createNotification: jest.fn().mockResolvedValue(undefined),
    updateInviteNotificationStatus: jest.fn().mockResolvedValue(undefined),
  };
  const mail = { sendInviteMember: jest.fn().mockResolvedValue(undefined) };
  const activities = { create: jest.fn().mockResolvedValue(undefined) };
  const entitlements = {
    assertWithinLimit: jest.fn().mockResolvedValue(undefined),
  };
  const transaction = { committed: false };
  const realtime = { publish: jest.fn(), evict: jest.fn() };
  const uow = {
    runInTransaction: jest.fn(
      async (work: (ctx: unknown) => Promise<unknown>) => {
        const result = await work(context);
        transaction.committed = true;
        return result;
      },
    ),
  };

  return {
    invites,
    memberships,
    members,
    workspaces,
    users,
    notifications,
    mail,
    activities,
    entitlements,
    transaction,
    realtime,
    invite: new InviteWorkspaceMemberHandler(
      invites as never,
      members as never,
      workspaces as never,
      users as never,
      notifications as never,
      mail as never,
      uow as never,
      entitlements as never,
      realtime as never,
    ),
    accept: new AcceptWorkspaceInviteHandler(
      invites as never,
      members as never,
      users as never,
      notifications as never,
      uow as never,
      activities as never,
      entitlements as never,
      realtime as never,
      workspaces as never,
    ),
    decline: new DeclineWorkspaceInviteHandler(
      invites as never,
      notifications as never,
      uow as never,
      realtime as never,
    ),
    resend: new ResendWorkspaceInviteHandler(
      invites as never,
      members as never,
      workspaces as never,
      users as never,
      mail as never,
      uow as never,
      entitlements as never,
      realtime as never,
    ),
    revoke: new RevokeWorkspaceInviteHandler(
      invites as never,
      members as never,
      realtime as never,
    ),
    link: new CreateWorkspaceInviteLinkHandler(
      invites as never,
      members as never,
      realtime as never,
    ),
  };
}

describe('Workspace invite handlers', () => {
  const environment = {
    FRONTEND_URL: process.env.FRONTEND_URL,
    CLIENT_URL: process.env.CLIENT_URL,
  };

  beforeEach(() => {
    process.env.FRONTEND_URL = 'http://app.test/';
    delete process.env.CLIENT_URL;
  });

  afterAll(() => {
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  describe('invite', () => {
    const command = (
      recipients: unknown[],
      role: WorkspaceRole | null = WorkspaceRole.MEMBER,
      invitedBy = OWNER,
    ) =>
      new InviteWorkspaceMemberCommand(WORKSPACE, invitedBy, {
        role_name: role,
        recipients,
      } as never);
    const byEmail = (email?: string) => ({
      type: InviteRecipientType.EMAIL,
      email,
    });
    const byUser = (userId?: string) => ({
      type: InviteRecipientType.USER,
      user_id: userId,
    });

    it('invites an email address once, reserves one seat and sends the link', async () => {
      const t = setup();

      const result = await t.invite.execute(
        command([byEmail(' Guest@Example.com '), byEmail(GUEST_EMAIL)]),
      );

      expect(result).toHaveLength(1);
      expect(t.realtime.publish).toHaveBeenCalledWith(
        `workspace:${WORKSPACE}`,
        {
          type: 'workspace.changed',
          payload: { workspaceId: WORKSPACE },
        },
      );
      expect(t.entitlements.assertWithinLimit).toHaveBeenCalledWith(
        WORKSPACE,
        BillingFeatureCode.MAX_MEMBERS,
        1,
        context,
      );
      const [saved, savedContext] = t.invites.save.mock.calls[0] as unknown as [
        WorkspaceInvite,
        unknown,
      ];
      expect(saved.getEmail()).toBe(GUEST_EMAIL);
      expect(savedContext).toBe(context);
      expect(t.notifications.createNotification).not.toHaveBeenCalled();
      expect(t.mail.sendInviteMember).toHaveBeenCalledWith(
        expect.objectContaining({
          to: GUEST_EMAIL,
          acceptUrl: `http://app.test/invite/workspace?token=${saved.getToken()}`,
        }),
      );
    });

    it('also notifies an invited account', async () => {
      const t = setup();

      await t.invite.execute(command([byUser(GUEST)]));

      expect(t.notifications.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          receiverId: GUEST,
          actorId: OWNER,
          workspaceId: WORKSPACE,
        }),
      );
    });

    it('keeps the invite and does not log the address when the email cannot be sent', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const t = setup();
      t.mail.sendInviteMember.mockRejectedValue(new Error('offline'));

      await expect(
        t.invite.execute(command([byEmail(GUEST_EMAIL)])),
      ).resolves.toHaveLength(1);
      await new Promise(setImmediate);

      expect(warn).toHaveBeenCalledWith(
        'Workspace invite email failed: offline',
      );
      warn.mockRestore();
    });

    it.each([
      ['account', byUser(OWNER)],
      ['email, ignoring case', byEmail('OWNER@example.com')],
    ])('rejects inviting yourself by %s', async (_label, recipient) => {
      const t = setup();

      await expect(t.invite.execute(command([recipient]))).rejects.toThrow(
        'You cannot invite yourself',
      );
      expect(t.invites.save).not.toHaveBeenCalled();
      expect(t.mail.sendInviteMember).not.toHaveBeenCalled();
    });

    it.each([
      ['account', byUser(GUEST)],
      ['email, ignoring case', byEmail(GUEST_EMAIL)],
    ])('rejects an existing member by %s', async (_label, recipient) => {
      const t = setup();
      t.memberships.set(GUEST, member(GUEST));
      t.members.findDetailsByWorkspace.mockResolvedValue([
        detail(GUEST, 'Guest@Example.com'),
      ]);

      await expect(
        t.invite.execute(command([recipient])),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(t.invites.save).not.toHaveBeenCalled();
    });

    it('rejects a second active invite but replaces an expired one', async () => {
      const t = setup();
      t.invites.findByWorkspaceAndEmail.mockResolvedValue(createInvite());
      await expect(
        t.invite.execute(command([byEmail(GUEST_EMAIL)])),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(t.invites.save).not.toHaveBeenCalled();

      t.invites.findByWorkspaceAndEmail.mockResolvedValue(
        createInvite({ expiresAt: expired() }),
      );
      await expect(
        t.invite.execute(command([byEmail(GUEST_EMAIL)])),
      ).resolves.toHaveLength(1);
    });

    it('saves and sends nothing when the plan is full', async () => {
      const t = setup();
      t.entitlements.assertWithinLimit.mockRejectedValue(
        new ForbiddenException('limit'),
      );

      await expect(
        t.invite.execute(command([byEmail(GUEST_EMAIL)])),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(t.invites.save).not.toHaveBeenCalled();
      expect(t.mail.sendInviteMember).not.toHaveBeenCalled();
    });

    it('lets only an owner invite another owner', async () => {
      const t = setup();
      t.memberships.set('member-1', member('member-1'));

      await expect(
        t.invite.execute(
          command([byEmail(GUEST_EMAIL)], WorkspaceRole.OWNER, 'member-1'),
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        t.invite.execute(command([byEmail(GUEST_EMAIL)], WorkspaceRole.OWNER)),
      ).resolves.toHaveLength(1);
    });

    it.each([
      ['no recipients', [], WorkspaceRole.MEMBER, BadRequestException],
      ['no role', [byEmail(GUEST_EMAIL)], null, BadRequestException],
      [
        'an empty email',
        [byEmail()],
        WorkspaceRole.MEMBER,
        BadRequestException,
      ],
      ['no user id', [byUser()], WorkspaceRole.MEMBER, BadRequestException],
      [
        'an unknown type',
        [{ type: 'OTHER' }],
        WorkspaceRole.MEMBER,
        BadRequestException,
      ],
    ])('rejects %s', async (_label, recipients, role, error) => {
      const t = setup();

      await expect(
        t.invite.execute(command(recipients, role)),
      ).rejects.toBeInstanceOf(error);
      expect(t.invites.save).not.toHaveBeenCalled();
    });

    it('rejects an unknown account and a workspace the inviter cannot open', async () => {
      const t = setup();
      t.users.findUserById.mockResolvedValueOnce(null as never);
      await expect(
        t.invite.execute(command([byUser('missing')])),
      ).rejects.toBeInstanceOf(NotFoundException);

      t.workspaces.findByUserIdAndWorkspaceId.mockResolvedValue(null);
      await expect(
        t.invite.execute(command([byEmail(GUEST_EMAIL)])),
      ).rejects.toMatchObject({ status: 404 });
      expect(t.invites.save).not.toHaveBeenCalled();
    });

    it('stops before saving when the app URL is missing', async () => {
      const t = setup();
      delete process.env.FRONTEND_URL;

      await expect(
        t.invite.execute(command([byEmail(GUEST_EMAIL)])),
      ).rejects.toBeInstanceOf(HttpException);
      expect(t.invites.save).not.toHaveBeenCalled();
    });
  });

  describe('accept', () => {
    const command = (email = ' GUEST@example.com ', userId = GUEST) =>
      new AcceptWorkspaceInviteCommand(' token ', userId, email);

    it('adds the member, records it and closes the email invite in one transaction', async () => {
      const invite = createInvite();
      const t = setup(invite);

      const result = await t.accept.execute(command());

      expect(result.status).toBe(WorkspaceInviteStatus.ACCEPTED);
      expect(t.realtime.publish).toHaveBeenCalledWith(
        `workspace:${WORKSPACE}`,
        {
          type: 'workspace.changed',
          payload: { workspaceId: WORKSPACE },
        },
      );
      expect(t.entitlements.assertWithinLimit).toHaveBeenCalledWith(
        WORKSPACE,
        BillingFeatureCode.MAX_MEMBERS,
        0,
        context,
      );
      const [saved, savedContext] = t.members.save.mock.calls[0] as unknown as [
        WorkspaceMember,
        unknown,
      ];
      expect(saved.getUserId()).toBe(GUEST);
      expect(saved.getRole()).toBe(WorkspaceRole.MEMBER);
      expect(savedContext).toBe(context);
      expect(t.activities.create).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: GUEST,
          action: ActivityAction.WORKSPACE_MEMBER_JOINED,
        }),
        context,
      );
      expect(
        t.notifications.updateInviteNotificationStatus,
      ).toHaveBeenCalledWith(
        {
          inviteId: invite.getId(),
          inviteStatus: WorkspaceInviteStatus.ACCEPTED,
        },
        context,
      );
    });

    it('reserves a seat for a link and promotes an existing guest', async () => {
      const t = setup(
        createInvite({
          type: WorkspaceInviteType.LINK,
          email: null,
          maxUses: 2,
        }),
      );
      const guest = WorkspaceMember.createGuest({
        workspaceId: WORKSPACE,
        userId: GUEST,
      });
      t.memberships.set(GUEST, guest);

      await t.accept.execute(command());

      expect(t.entitlements.assertWithinLimit).toHaveBeenCalledWith(
        WORKSPACE,
        BillingFeatureCode.MAX_MEMBERS,
        1,
        context,
      );
      expect(t.members.save).toHaveBeenCalledWith(guest, context);
      expect(guest.isMember()).toBe(true);
    });

    it.each([
      ['another email', {}, 'other@example.com', ForbiddenException],
      [
        'another account',
        { userId: 'other-user' },
        GUEST_EMAIL,
        ForbiddenException,
      ],
      ['an empty email', {}, ' ', BadRequestException],
      [
        'an invite without an email',
        { email: null },
        GUEST_EMAIL,
        BadRequestException,
      ],
      [
        'a revoked invite',
        { status: WorkspaceInviteStatus.REVOKED },
        GUEST_EMAIL,
        BadRequestException,
      ],
      [
        'an accepted invite',
        { status: WorkspaceInviteStatus.ACCEPTED },
        GUEST_EMAIL,
        BadRequestException,
      ],
      [
        'an expired invite',
        { expiresAt: expired() },
        GUEST_EMAIL,
        BadRequestException,
      ],
      [
        'a used-up link',
        { type: WorkspaceInviteType.LINK, maxUses: 1, usedCount: 1 },
        GUEST_EMAIL,
        BadRequestException,
      ],
    ])('rejects %s', async (_label, overrides, email, error) => {
      const t = setup(createInvite(overrides));

      await expect(t.accept.execute(command(email))).rejects.toBeInstanceOf(
        error,
      );
      expect(t.members.save).not.toHaveBeenCalled();
      expect(t.invites.save).not.toHaveBeenCalled();
    });

    it('rejects a missing invite, a missing account and an existing member', async () => {
      const t = setup(createInvite());
      t.users.findUserById.mockResolvedValueOnce(null as never);
      await expect(t.accept.execute(command())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      t.memberships.set(GUEST, member(GUEST));
      await expect(t.accept.execute(command())).rejects.toThrow(
        'already a member',
      );
      t.invites.findByToken.mockResolvedValue(null);
      await expect(t.accept.execute(command())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(t.members.save).not.toHaveBeenCalled();
    });

    it('checks the invite again inside the transaction', async () => {
      const t = setup(createInvite());
      t.invites.findByToken
        .mockResolvedValueOnce(createInvite())
        .mockResolvedValueOnce(
          createInvite({ status: WorkspaceInviteStatus.REVOKED }),
        );

      await expect(t.accept.execute(command())).rejects.toThrow(
        'no longer valid',
      );
      expect(t.invites.findByToken).toHaveBeenLastCalledWith('token', context);
      expect(t.members.save).not.toHaveBeenCalled();
    });

    it('adds nobody when the plan is full', async () => {
      const t = setup(createInvite());
      t.entitlements.assertWithinLimit.mockRejectedValue(
        new ForbiddenException('limit'),
      );

      await expect(t.accept.execute(command())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(t.members.save).not.toHaveBeenCalled();
      expect(t.invites.save).not.toHaveBeenCalled();
    });
  });

  describe('decline', () => {
    const command = (email = GUEST_EMAIL) =>
      new DeclineWorkspaceInviteCommand('token', GUEST, email);

    it('closes the invite and updates its notification', async () => {
      const invite = createInvite({ userId: GUEST });
      const t = setup(invite);

      const result = await t.decline.execute(command('GUEST@example.com'));

      expect(result.status).toBe(WorkspaceInviteStatus.DECLINED);
      expect(t.invites.save).toHaveBeenCalledWith(invite, context);
      expect(t.realtime.publish).toHaveBeenCalledWith(
        `workspace:${WORKSPACE}`,
        {
          type: 'workspace.changed',
          payload: { workspaceId: WORKSPACE },
        },
      );
      expect(
        t.notifications.updateInviteNotificationStatus,
      ).toHaveBeenCalledWith(
        {
          inviteId: invite.getId(),
          inviteStatus: WorkspaceInviteStatus.DECLINED,
        },
        context,
      );
    });

    it.each([
      [
        'a shared link',
        { type: WorkspaceInviteType.LINK },
        GUEST_EMAIL,
        BadRequestException,
      ],
      [
        'another account',
        { userId: 'other-user' },
        GUEST_EMAIL,
        ForbiddenException,
      ],
      ['another email', {}, 'other@example.com', ForbiddenException],
      ['an empty email', {}, '', BadRequestException],
      [
        'an invite without an email',
        { email: null },
        GUEST_EMAIL,
        BadRequestException,
      ],
      [
        'a closed invite',
        { status: WorkspaceInviteStatus.DECLINED },
        GUEST_EMAIL,
        BadRequestException,
      ],
      [
        'an expired invite',
        { expiresAt: expired() },
        GUEST_EMAIL,
        BadRequestException,
      ],
    ])('rejects %s', async (_label, overrides, email, error) => {
      const t = setup(createInvite(overrides));

      await expect(t.decline.execute(command(email))).rejects.toBeInstanceOf(
        error,
      );
      expect(t.invites.save).not.toHaveBeenCalled();
    });

    it('rejects a missing token or invite', async () => {
      const t = setup();

      await expect(
        t.decline.execute(
          new DeclineWorkspaceInviteCommand(' ', GUEST, GUEST_EMAIL),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(t.decline.execute(command())).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('resend', () => {
    const command = (resentBy = OWNER, workspaceId = WORKSPACE) =>
      new ResendWorkspaceInviteCommand('invite-1', resentBy, workspaceId);

    it.each([
      ['a pending invite past its date', WorkspaceInviteStatus.PENDING],
      ['an EXPIRED invite', WorkspaceInviteStatus.EXPIRED],
    ])('makes %s usable again with the same token', async (_label, status) => {
      const invite = createInvite({ status, expiresAt: expired() });
      const token = invite.getToken();
      const t = setup(invite);
      const before = Date.now();

      const result = await t.resend.execute(command());

      expect(t.entitlements.assertWithinLimit).toHaveBeenCalledWith(
        WORKSPACE,
        BillingFeatureCode.MAX_MEMBERS,
        1,
        context,
      );
      expect(t.invites.save).toHaveBeenCalledWith(invite, context);
      expect(result.status).toBe(WorkspaceInviteStatus.PENDING);
      expect(invite.getExpiresAt().getTime()).toBeGreaterThanOrEqual(
        before + EMAIL_INVITE_LIFETIME_MS,
      );
      expect(t.mail.sendInviteMember).toHaveBeenCalledWith(
        expect.objectContaining({
          to: GUEST_EMAIL,
          acceptUrl: `http://app.test/invite/workspace?token=${token}`,
        }),
      );

      const accepted = await t.accept.execute(
        new AcceptWorkspaceInviteCommand(token, GUEST, GUEST_EMAIL),
      );
      expect(accepted.status).toBe(WorkspaceInviteStatus.ACCEPTED);
    });

    it('renews an active invite without taking another seat', async () => {
      const invite = createInvite();
      const previous = invite.getExpiresAt();
      const t = setup(invite);

      await t.resend.execute(command());

      expect(t.realtime.publish).toHaveBeenCalledWith(
        `workspace:${WORKSPACE}`,
        {
          type: 'workspace.changed',
          payload: { workspaceId: WORKSPACE },
        },
      );
      expect(t.entitlements.assertWithinLimit).toHaveBeenCalledWith(
        WORKSPACE,
        BillingFeatureCode.MAX_MEMBERS,
        0,
        context,
      );
      expect(invite.getExpiresAt().getTime()).toBeGreaterThan(
        previous.getTime(),
      );
    });

    it('locks the workspace before the invite and emails after commit', async () => {
      const t = setup(createInvite());
      t.mail.sendInviteMember.mockImplementation(() => {
        expect(t.transaction.committed).toBe(true);
        return Promise.resolve();
      });

      await t.resend.execute(command());

      expect(
        t.entitlements.assertWithinLimit.mock.invocationCallOrder[0],
      ).toBeLessThan(t.invites.findByIdForUpdate.mock.invocationCallOrder[0]);
      expect(t.mail.sendInviteMember).toHaveBeenCalledTimes(1);
    });

    it('does not reopen an invite revoked while resending', async () => {
      const t = setup(createInvite());
      const revoked = createInvite({ status: WorkspaceInviteStatus.REVOKED });
      t.invites.findByIdForUpdate.mockResolvedValue(revoked);

      await expect(t.resend.execute(command())).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(revoked.getStatus()).toBe(WorkspaceInviteStatus.REVOKED);
      expect(t.invites.save).not.toHaveBeenCalled();
      expect(t.mail.sendInviteMember).not.toHaveBeenCalled();
    });

    it('keeps the old date when the plan is full', async () => {
      const invite = createInvite({ expiresAt: expired() });
      const previous = invite.getExpiresAt();
      const t = setup(invite);
      t.entitlements.assertWithinLimit.mockRejectedValue(
        new ForbiddenException('limit'),
      );

      await expect(t.resend.execute(command())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(invite.getExpiresAt()).toBe(previous);
      expect(t.mail.sendInviteMember).not.toHaveBeenCalled();
    });

    it('rejects a recipient who already joined, ignoring case', async () => {
      const t = setup(createInvite({ expiresAt: expired() }));
      t.members.findDetailsByWorkspace.mockResolvedValue([
        detail(GUEST, 'GUEST@example.com'),
      ]);

      await expect(t.resend.execute(command())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(t.invites.save).not.toHaveBeenCalled();
    });

    it('rejects an old invite when a newer one is active, ignoring case', async () => {
      const t = setup(createInvite({ expiresAt: expired() }));
      t.invites.findPendingByWorkspaceId.mockResolvedValue([
        createInvite({ email: 'Guest@Example.com' }),
      ]);

      await expect(t.resend.execute(command())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(t.invites.save).not.toHaveBeenCalled();
    });

    it('does not treat the invite itself as a duplicate', async () => {
      const invite = createInvite();
      const t = setup(invite);
      t.invites.findPendingByWorkspaceId.mockResolvedValue([invite]);

      await expect(t.resend.execute(command())).resolves.toBeDefined();
    });

    it.each([
      [
        'a link',
        { type: WorkspaceInviteType.LINK },
        OWNER,
        WORKSPACE,
        BadRequestException,
      ],
      [
        'an accepted invite',
        { status: WorkspaceInviteStatus.ACCEPTED },
        OWNER,
        WORKSPACE,
        BadRequestException,
      ],
      ['another workspace', {}, OWNER, 'workspace-2', NotFoundException],
      [
        'a person who is not the owner',
        {},
        GUEST,
        WORKSPACE,
        ForbiddenException,
      ],
    ])('rejects %s', async (_label, overrides, actor, workspaceId, error) => {
      const t = setup(createInvite(overrides));
      t.memberships.set(GUEST, member(GUEST));

      await expect(
        t.resend.execute(command(actor, workspaceId)),
      ).rejects.toBeInstanceOf(error);
      expect(t.invites.save).not.toHaveBeenCalled();
      expect(t.mail.sendInviteMember).not.toHaveBeenCalled();
    });

    it('renews nothing without an app URL or a workspace', async () => {
      const t = setup(createInvite());
      t.workspaces.findByUserIdAndWorkspaceId.mockResolvedValue(null);
      await expect(t.resend.execute(command())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      delete process.env.FRONTEND_URL;
      await expect(t.resend.execute(command())).rejects.toBeInstanceOf(
        HttpException,
      );
      expect(t.invites.save).not.toHaveBeenCalled();
    });
  });

  describe('revoke', () => {
    const command = (revokedBy = OWNER, workspaceId = WORKSPACE) =>
      new RevokeWorkspaceInviteCommand('invite-1', revokedBy, workspaceId);

    it('lets the owner revoke a pending invite', async () => {
      const t = setup(createInvite());

      const result = await t.revoke.execute(command());

      expect(result.status).toBe(WorkspaceInviteStatus.REVOKED);
      expect(t.realtime.publish).toHaveBeenCalledWith(
        `workspace:${WORKSPACE}`,
        {
          type: 'workspace.changed',
          payload: { workspaceId: WORKSPACE },
        },
      );
    });

    it.each([
      ['another workspace', {}, OWNER, 'workspace-2', NotFoundException],
      [
        'a person who is not the owner',
        {},
        GUEST,
        WORKSPACE,
        ForbiddenException,
      ],
      [
        'an accepted invite',
        { status: WorkspaceInviteStatus.ACCEPTED },
        OWNER,
        WORKSPACE,
        BadRequestException,
      ],
    ])('rejects %s', async (_label, overrides, actor, workspaceId, error) => {
      const t = setup(createInvite(overrides));

      await expect(
        t.revoke.execute(command(actor, workspaceId)),
      ).rejects.toBeInstanceOf(error);
      expect(t.invites.save).not.toHaveBeenCalled();
      expect(t.realtime.publish).not.toHaveBeenCalled();
    });
  });

  describe('create link', () => {
    const command = (dto: object, invitedBy = OWNER) =>
      new CreateWorkspaceInviteLinkCommand(WORKSPACE, invitedBy, dto as never);

    it('uses the requested limit and lifetime', async () => {
      const t = setup();
      const before = Date.now();

      await t.link.execute(
        command({
          role_name: WorkspaceRole.MEMBER,
          max_uses: 5,
          expires_in_days: 2,
        }),
      );

      const saved = t.invites.save.mock.calls[0][0];
      const lifetime = saved.getExpiresAt().getTime() - before;
      expect(saved.getMaxUses()).toBe(5);
      expect(t.realtime.publish).toHaveBeenCalledWith(
        `workspace:${WORKSPACE}`,
        {
          type: 'workspace.changed',
          payload: { workspaceId: WORKSPACE },
        },
      );
      expect(lifetime).toBeGreaterThanOrEqual(2 * 24 * 60 * 60 * 1000);
      expect(lifetime).toBeLessThan(3 * 24 * 60 * 60 * 1000);
    });

    it('lets only an owner create an owner link', async () => {
      const t = setup();
      t.memberships.set(GUEST, member(GUEST));

      await expect(
        t.link.execute(command({ role_name: WorkspaceRole.OWNER }, GUEST)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(t.invites.save).not.toHaveBeenCalled();
      await expect(
        t.link.execute(command({ role_name: WorkspaceRole.OWNER })),
      ).resolves.toBeDefined();
    });

    it('rejects a missing role', async () => {
      const t = setup();

      await expect(t.link.execute(command({}))).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(t.invites.save).not.toHaveBeenCalled();
    });
  });
});
