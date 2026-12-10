import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ActivityAction } from 'src/modules/activity/domain/entities/activity.entity';
import { BillingFeatureCode } from 'src/modules/billing/domain/constants/billing-feature-code.constant';
import { TEAMSPACE_INVITATION_LIFETIME_MS } from 'src/modules/teamspace/application/services/teamspace-invitation-policy';
import {
  createTeamspaceInviteToken,
  hashTeamspaceInviteToken,
} from 'src/modules/teamspace/application/services/teamspace-invite-token';
import { Teamspace } from 'src/modules/teamspace/domain/aggregates/teamspace/teamspace.aggregate';
import { TeamspaceInvitation } from 'src/modules/teamspace/domain/entities/teamspace-invitation.entity';
import { TeamspaceInviteLink } from 'src/modules/teamspace/domain/entities/teamspace-invite-link.entity';
import { TeamspaceMember } from 'src/modules/teamspace/domain/entities/teamspace-member.entity';
import { TeamspaceInvitationStatus } from 'src/modules/teamspace/domain/enums/teamspace-invitation-status.enum';
import { TeamspaceRole } from 'src/modules/teamspace/domain/enums/teamspace-role.enum';
import { TeamspaceVisibility } from 'src/modules/teamspace/domain/enums/teamspace-visibility.enum';
import { WorkspaceMember } from 'src/modules/workspace/domain/aggregates/workspace-member/workspace-member.aggregate';
import { WorkspaceRole } from 'src/modules/workspace/domain/enums/workspace-role.enum';
import { QueryFailedError } from 'typeorm';
import { AcceptTeamspaceInvitationCommand } from './accept-teamspace-invitation/accept-teamspace-invitation.command';
import { AcceptTeamspaceInvitationHandler } from './accept-teamspace-invitation/accept-teamspace-invitation.handler';
import { CreateTeamspaceInviteLinkCommand } from './create-teamspace-invite-link/create-teamspace-invite-link.command';
import { CreateTeamspaceInviteLinkHandler } from './create-teamspace-invite-link/create-teamspace-invite-link.handler';
import { CreateTeamspaceCommand } from './create-teamspace/create-teamspace.command';
import { CreateTeamspaceHandler } from './create-teamspace/create-teamspace.handler';
import { DeclineTeamspaceInvitationCommand } from './decline-teamspace-invitation/decline-teamspace-invitation.command';
import { DeclineTeamspaceInvitationHandler } from './decline-teamspace-invitation/decline-teamspace-invitation.handler';
import { InviteTeamspaceMemberCommand } from './invite-teamspace-member/invite-teamspace-member.command';
import { InviteTeamspaceMemberHandler } from './invite-teamspace-member/invite-teamspace-member.handler';
import { JoinTeamspaceByLinkCommand } from './join-teamspace-by-link/join-teamspace-by-link.command';
import { JoinTeamspaceByLinkHandler } from './join-teamspace-by-link/join-teamspace-by-link.handler';
import { JoinTeamspaceCommand } from './join-teamspace/join-teamspace.command';
import { JoinTeamspaceHandler } from './join-teamspace/join-teamspace.handler';
import { RemoveTeamspaceMemberCommand } from './remove-teamspace-member/remove-teamspace-member.command';
import { RemoveTeamspaceMemberHandler } from './remove-teamspace-member/remove-teamspace-member.handler';
import { ResendTeamspaceInvitationCommand } from './resend-teamspace-invitation/resend-teamspace-invitation.command';
import { ResendTeamspaceInvitationHandler } from './resend-teamspace-invitation/resend-teamspace-invitation.handler';
import { RevokeTeamspaceInvitationCommand } from './revoke-teamspace-invitation/revoke-teamspace-invitation.command';
import { RevokeTeamspaceInvitationHandler } from './revoke-teamspace-invitation/revoke-teamspace-invitation.handler';
import { RevokeTeamspaceInviteLinkCommand } from './revoke-teamspace-invite-link/revoke-teamspace-invite-link.command';
import { RevokeTeamspaceInviteLinkHandler } from './revoke-teamspace-invite-link/revoke-teamspace-invite-link.handler';
import { UpdateTeamspaceJoinSettingsCommand } from './update-teamspace-join-settings/update-teamspace-join-settings.command';
import { UpdateTeamspaceJoinSettingsHandler } from './update-teamspace-join-settings/update-teamspace-join-settings.handler';
import { UpdateTeamspaceCommand } from './update-teamspace/update-teamspace.command';
import { UpdateTeamspaceHandler } from './update-teamspace/update-teamspace.handler';

const WORKSPACE = 'workspace-1';
const OWNER = 'owner-user';
const TARGET = 'target-user';
const DAY_MS = 24 * 60 * 60 * 1000;
const context = { transaction: true };
const past = () => new Date(Date.now() - 60_000);
const soon = () => new Date(Date.now() + 60_000);

const uniqueViolation = (constraint: string) =>
  new QueryFailedError('INSERT', [], {
    code: '23505',
    constraint,
  } as unknown as Error);

function setup() {
  const teamspace = Teamspace.create({
    workspaceId: WORKSPACE,
    name: 'Product',
    slug: 'product',
    createdBy: OWNER,
  });
  const owner = WorkspaceMember.createMember({
    workspaceId: WORKSPACE,
    userId: OWNER,
    role: WorkspaceRole.MEMBER,
  });
  const target = WorkspaceMember.createMember({
    workspaceId: WORKSPACE,
    userId: TARGET,
    role: WorkspaceRole.MEMBER,
  });
  const people = [owner, target];
  const teamMembers = [
    TeamspaceMember.create({
      teamspaceId: teamspace.getId(),
      workspaceMemberId: owner.getId(),
      roleName: TeamspaceRole.OWNER,
    }),
  ];

  const teamspaces = {
    findById: jest.fn((id: string) =>
      Promise.resolve(id === teamspace.getId() ? teamspace : null),
    ),
    existsBySlug: jest.fn().mockResolvedValue(false),
    save: jest.fn((value: Teamspace) => Promise.resolve(value)),
  };
  const members = {
    findById: jest.fn((id: string) =>
      Promise.resolve(teamMembers.find((m) => m.getId() === id) ?? null),
    ),
    findByTeamspaceId: jest.fn(() => Promise.resolve(teamMembers)),
    findByTeamspaceAndWorkspaceMember: jest.fn(
      (_teamspaceId: string, workspaceMemberId: string) =>
        Promise.resolve(
          teamMembers.find(
            (m) => m.getWorkspaceMemberId() === workspaceMemberId,
          ) ?? null,
        ),
    ),
    exists: jest.fn((_teamspaceId: string, workspaceMemberId: string) =>
      Promise.resolve(
        teamMembers.some((m) => m.getWorkspaceMemberId() === workspaceMemberId),
      ),
    ),
    save: jest.fn((value: TeamspaceMember) => Promise.resolve(value)),
    deleteById: jest.fn().mockResolvedValue(true),
  };
  const invitations = {
    findById: jest.fn().mockResolvedValue(null),
    findByIdForUpdate: jest.fn().mockResolvedValue(null),
    findPendingByTeamspaceAndWorkspaceMemberForUpdate: jest
      .fn()
      .mockResolvedValue(null),
    save: jest.fn((value: TeamspaceInvitation) => Promise.resolve(value)),
  };
  const links = {
    findByTokenHash: jest.fn().mockResolvedValue(null),
    findByIdForUpdate: jest.fn().mockResolvedValue(null),
    save: jest.fn((value: TeamspaceInviteLink) => Promise.resolve(value)),
  };
  const workspaceMembers = {
    findById: jest.fn((id: string) =>
      Promise.resolve(people.find((p) => p.getId() === id) ?? null),
    ),
    findByWorkspaceAndUser: jest.fn((workspaceId: string, userId: string) =>
      Promise.resolve(
        people.find(
          (p) => p.getWorkspaceId() === workspaceId && p.getUserId() === userId,
        ) ?? null,
      ),
    ),
  };
  const lock = {
    lockForMembershipChange: jest.fn().mockResolvedValue(undefined),
    lockForCreation: jest.fn().mockResolvedValue(undefined),
  };
  const uow = {
    runInTransaction: jest.fn((work: (ctx: unknown) => Promise<unknown>) =>
      work(context),
    ),
  };
  const authorization = { authorize: jest.fn().mockResolvedValue(true) };
  const activities = { create: jest.fn().mockResolvedValue(undefined) };
  const outbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
  const entitlements = {
    assertWithinLimit: jest.fn().mockResolvedValue(undefined),
  };

  const t = teamspaces as never;
  const m = members as never;
  const i = invitations as never;
  const l = links as never;
  const w = workspaceMembers as never;
  const k = lock as never;
  const u = uow as never;
  const a = authorization as never;
  const c = activities as never;

  return {
    teamspace,
    owner,
    target,
    people,
    teamMembers,
    teamspaces,
    members,
    invitations,
    links,
    workspaceMembers,
    lock,
    authorization,
    activities,
    outbox,
    entitlements,
    useInvitation(invitation: TeamspaceInvitation) {
      invitations.findById.mockResolvedValue(invitation);
      invitations.findByIdForUpdate.mockResolvedValue(invitation);
      return invitation;
    },
    useLink(link: TeamspaceInviteLink) {
      links.findByTokenHash.mockResolvedValue(link);
      links.findByIdForUpdate.mockResolvedValue(link);
      return link;
    },
    addTeamMember(person: WorkspaceMember, roleName: TeamspaceRole) {
      const added = TeamspaceMember.create({
        teamspaceId: teamspace.getId(),
        workspaceMemberId: person.getId(),
        roleName,
      });
      teamMembers.push(added);
      return added;
    },
    makeGuest(userId: string) {
      const index = people.findIndex((p) => p.getUserId() === userId);
      people[index] = WorkspaceMember.createGuest({
        workspaceId: WORKSPACE,
        userId,
      });
      return people[index];
    },
    create: new CreateTeamspaceHandler(
      t,
      m,
      w,
      u,
      k,
      c,
      entitlements as never,
      realtime as never,
    ),
    invite: new InviteTeamspaceMemberHandler(
      t,
      m,
      i,
      w,
      k,
      u,
      a,
      outbox as never,
      realtime as never,
    ),
    resend: new ResendTeamspaceInvitationHandler(
      t,
      m,
      i,
      w,
      k,
      u,
      a,
      outbox as never,
      realtime as never,
    ),
    accept: new AcceptTeamspaceInvitationHandler(
      t,
      m,
      i,
      w,
      k,
      u,
      c,
      realtime as never,
    ),
    decline: new DeclineTeamspaceInvitationHandler(
      t,
      i,
      w,
      k,
      u,
      realtime as never,
    ),
    revoke: new RevokeTeamspaceInvitationHandler(
      t,
      m,
      i,
      w,
      k,
      u,
      a,
      realtime as never,
    ),
    join: new JoinTeamspaceHandler(t, m, w, k, u, c, realtime as never),
    joinByLink: new JoinTeamspaceByLinkHandler(
      l,
      t,
      m,
      w,
      k,
      u,
      c,
      realtime as never,
    ),
    createLink: new CreateTeamspaceInviteLinkHandler(
      t,
      m,
      l,
      w,
      k,
      u,
      a,
      realtime as never,
    ),
    revokeLink: new RevokeTeamspaceInviteLinkHandler(
      t,
      m,
      l,
      w,
      k,
      u,
      a,
      realtime as never,
    ),
    remove: new RemoveTeamspaceMemberHandler(
      t,
      m,
      w,
      k,
      u,
      a,
      c,
      realtime as never,
    ),
    update: new UpdateTeamspaceHandler(t, m, w, k, u, a, c, realtime as never),
    settings: new UpdateTeamspaceJoinSettingsHandler(
      t,
      m,
      w,
      k,
      u,
      a,
      realtime as never,
    ),
  };
}

type Setup = ReturnType<typeof setup>;

const createInvitation = (
  t: Setup,
  expiresAt = soon(),
  status = TeamspaceInvitationStatus.PENDING,
) =>
  TeamspaceInvitation.restore({
    id: 'invitation-1',
    teamspaceId: t.teamspace.getId(),
    workspaceMemberId: t.target.getId(),
    invitedBy: OWNER,
    status,
    expiresAt,
    acceptedAt: null,
    createdAt: past(),
    updatedAt: past(),
  });

const createLink = (
  t: Setup,
  token: string,
  overrides: { expiresAt?: Date; maxUses?: number | null } = {},
) =>
  TeamspaceInviteLink.create({
    teamspaceId: t.teamspace.getId(),
    tokenHash: hashTeamspaceInviteToken(token),
    createdBy: OWNER,
    expiresAt: soon(),
    maxUses: null,
    ...overrides,
  });

const realtime = {
  publish: jest.fn(),
  evict: jest.fn(),
  revalidateUser: jest.fn(),
  revalidateRoom: jest.fn(),
};

const expectTeamspaceChanged = (t: Setup) =>
  expect(realtime.publish).toHaveBeenCalledWith(
    `workspace:${t.teamspace.getWorkspaceId()}`,
    {
      type: 'teamspace.changed',
      payload: { teamspaceId: t.teamspace.getId() },
    },
  );

describe('Teamspace access handlers', () => {
  beforeEach(() => realtime.publish.mockClear());

  describe('owner-only changes', () => {
    const actions: [
      string,
      (t: Setup) => Promise<unknown>,
      (t: Setup) => jest.Mock,
    ][] = [
      [
        'invite',
        (t) =>
          t.invite.execute(
            new InviteTeamspaceMemberCommand(
              t.teamspace.getId(),
              t.target.getId(),
              OWNER,
            ),
          ),
        (t) => t.invitations.save,
      ],
      [
        'resend',
        (t) =>
          t.resend.execute(
            new ResendTeamspaceInvitationCommand('invitation-1', OWNER),
          ),
        (t) => t.invitations.save,
      ],
      [
        'revoke an invitation',
        (t) =>
          t.revoke.execute(
            new RevokeTeamspaceInvitationCommand('invitation-1', OWNER),
          ),
        (t) => t.invitations.save,
      ],
      [
        'create a link',
        (t) =>
          t.createLink.execute(
            new CreateTeamspaceInviteLinkCommand(t.teamspace.getId(), OWNER),
          ),
        (t) => t.links.save,
      ],
      [
        'revoke a link',
        (t) =>
          t.revokeLink.execute(
            new RevokeTeamspaceInviteLinkCommand(
              t.teamspace.getId(),
              'link-1',
              OWNER,
            ),
          ),
        (t) => t.links.save,
      ],
      [
        'remove a member',
        (t) =>
          t.remove.execute(
            new RemoveTeamspaceMemberCommand(
              t.teamspace.getId(),
              t.teamMembers[0].getId(),
              OWNER,
            ),
          ),
        (t) => t.members.deleteById,
      ],
      [
        'rename',
        (t) =>
          t.update.execute(
            new UpdateTeamspaceCommand(t.teamspace.getId(), OWNER, 'New name'),
          ),
        (t) => t.teamspaces.save,
      ],
      [
        'change visibility',
        (t) =>
          t.settings.execute(
            new UpdateTeamspaceJoinSettingsCommand(
              t.teamspace.getId(),
              TeamspaceVisibility.PRIVATE,
              OWNER,
            ),
          ),
        (t) => t.teamspaces.save,
      ],
    ];

    const prepare = () => {
      const t = setup();
      t.useInvitation(createInvitation(t));
      t.useLink(createLink(t, createTeamspaceInviteToken()));
      return t;
    };

    it.each(actions)(
      '%s: stops before any change without permission',
      async (_label, run, write) => {
        const t = prepare();
        t.authorization.authorize.mockResolvedValue(false);

        await expect(run(t)).rejects.toBeInstanceOf(ForbiddenException);
        expect(write(t)).not.toHaveBeenCalled();
        expect(t.lock.lockForMembershipChange).not.toHaveBeenCalled();
      },
    );

    it.each(actions)(
      '%s: stops when the owner role is lost before the lock',
      async (_label, run, write) => {
        const t = prepare();
        t.lock.lockForMembershipChange.mockImplementation(() => {
          t.teamMembers[0].changeRole(TeamspaceRole.MEMBER);
          return Promise.resolve();
        });

        await expect(run(t)).rejects.toBeInstanceOf(ForbiddenException);
        expect(t.lock.lockForMembershipChange).toHaveBeenCalledWith(
          expect.any(String),
          t.teamspace.getId(),
          OWNER,
          context,
        );
        expect(write(t)).not.toHaveBeenCalled();
      },
    );

    it.each(actions)(
      '%s: rejects a deleted teamspace',
      async (_label, run, write) => {
        const t = prepare();
        t.teamspaces.findById.mockResolvedValue(null);

        await expect(run(t)).rejects.toBeInstanceOf(NotFoundException);
        expect(write(t)).not.toHaveBeenCalled();
      },
    );
  });

  describe('invite', () => {
    const run = (t: Setup, workspaceMemberId = t.target.getId()) =>
      t.invite.execute(
        new InviteTeamspaceMemberCommand(
          t.teamspace.getId(),
          workspaceMemberId,
          OWNER,
        ),
      );

    it('saves a seven-day invitation and queues its delivery in the same transaction', async () => {
      const t = setup();
      const before = Date.now();

      await run(t);

      const [saved, savedContext] = t.invitations.save.mock
        .calls[0] as unknown as [TeamspaceInvitation, unknown];
      expect(saved.getWorkspaceMemberId()).toBe(t.target.getId());
      expect(saved.getInvitedBy()).toBe(OWNER);
      expect(saved.getExpiresAt().getTime()).toBeGreaterThanOrEqual(
        before + TEAMSPACE_INVITATION_LIFETIME_MS,
      );
      expect(savedContext).toBe(context);
      expect(t.outbox.enqueue).toHaveBeenCalledWith(saved.getId(), context);
      expectTeamspaceChanged(t);
    });

    it('rejects a guest, someone outside the workspace and an existing member', async () => {
      const t = setup();
      await expect(run(t, 'unknown')).rejects.toBeInstanceOf(NotFoundException);

      const outsider = WorkspaceMember.createMember({
        workspaceId: 'workspace-2',
        userId: 'outsider',
        role: WorkspaceRole.OWNER,
      });
      t.people.push(outsider);
      await expect(run(t, outsider.getId())).rejects.toBeInstanceOf(
        NotFoundException,
      );

      const guest = t.makeGuest(TARGET);
      await expect(run(t, guest.getId())).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      await expect(run(t, t.owner.getId())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(t.invitations.save).not.toHaveBeenCalled();
      expect(t.outbox.enqueue).not.toHaveBeenCalled();
    });

    it('allows one active invitation but replaces an expired one', async () => {
      const t = setup();
      const find =
        t.invitations.findPendingByTeamspaceAndWorkspaceMemberForUpdate;
      find.mockResolvedValue(createInvitation(t));
      await expect(run(t)).rejects.toBeInstanceOf(ConflictException);
      expect(t.invitations.save).not.toHaveBeenCalled();

      const old = createInvitation(t, past());
      find.mockResolvedValue(old);
      await run(t);

      expect(old.getStatus()).toBe(TeamspaceInvitationStatus.EXPIRED);
      expect(t.invitations.save).toHaveBeenCalledTimes(2);
      expect(t.outbox.enqueue).toHaveBeenCalledTimes(1);
    });

    it('reports a duplicate from the database but keeps other errors', async () => {
      const t = setup();
      t.invitations.save.mockRejectedValueOnce(
        uniqueViolation('UQ_teamspace_invitations_pending'),
      );
      await expect(run(t)).rejects.toBeInstanceOf(ConflictException);

      const other = uniqueViolation('UQ_other');
      t.invitations.save.mockRejectedValueOnce(other);
      await expect(run(t)).rejects.toBe(other);
    });
  });

  describe('resend', () => {
    const run = (t: Setup) =>
      t.resend.execute(
        new ResendTeamspaceInvitationCommand('invitation-1', OWNER),
      );

    it('renews an active invitation', async () => {
      const t = setup();
      const invitation = t.useInvitation(createInvitation(t));
      const previous = invitation.getExpiresAt().getTime();

      const result = await run(t);

      expect(invitation.getExpiresAt().getTime()).toBeGreaterThan(previous);
      expect(t.invitations.save).toHaveBeenCalledTimes(1);
      expect(result.id).toBe('invitation-1');
      expect(t.outbox.enqueue).toHaveBeenCalledWith('invitation-1', context);
      expectTeamspaceChanged(t);
    });

    it('closes an expired invitation and sends a usable new one', async () => {
      const t = setup();
      const old = t.useInvitation(createInvitation(t, past()));

      const result = await run(t);

      expect(old.getStatus()).toBe(TeamspaceInvitationStatus.EXPIRED);
      const created = t.invitations.save.mock.calls[1][0];
      expect(created.getId()).not.toBe(old.getId());
      expect(created.canAccept()).toBe(true);
      expect(result.id).toBe(created.getId());
      expect(t.outbox.enqueue).toHaveBeenCalledWith(created.getId(), context);
    });

    it('does not add a second active invitation', async () => {
      const t = setup();
      t.useInvitation(
        createInvitation(t, past(), TeamspaceInvitationStatus.EXPIRED),
      );
      t.invitations.findPendingByTeamspaceAndWorkspaceMemberForUpdate.mockResolvedValue(
        TeamspaceInvitation.create({
          teamspaceId: t.teamspace.getId(),
          workspaceMemberId: t.target.getId(),
          invitedBy: OWNER,
          expiresAt: soon(),
        }),
      );

      await expect(run(t)).rejects.toBeInstanceOf(ConflictException);
      expect(t.invitations.save).not.toHaveBeenCalled();
      expect(t.outbox.enqueue).not.toHaveBeenCalled();
    });

    it('also closes another invitation that has expired', async () => {
      const t = setup();
      t.useInvitation(
        createInvitation(t, past(), TeamspaceInvitationStatus.EXPIRED),
      );
      const other = TeamspaceInvitation.create({
        teamspaceId: t.teamspace.getId(),
        workspaceMemberId: t.target.getId(),
        invitedBy: OWNER,
        expiresAt: past(),
      });
      t.invitations.findPendingByTeamspaceAndWorkspaceMemberForUpdate.mockResolvedValue(
        other,
      );

      await run(t);

      expect(other.getStatus()).toBe(TeamspaceInvitationStatus.EXPIRED);
      expect(t.outbox.enqueue).toHaveBeenCalledTimes(1);
    });

    it.each([
      TeamspaceInvitationStatus.ACCEPTED,
      TeamspaceInvitationStatus.DECLINED,
      TeamspaceInvitationStatus.REVOKED,
    ])('rejects a %s invitation', async (status) => {
      const t = setup();
      t.useInvitation(createInvitation(t, soon(), status));

      await expect(run(t)).rejects.toBeInstanceOf(ConflictException);
      expect(t.outbox.enqueue).not.toHaveBeenCalled();
    });

    it('rejects a missing invitation, a recipient who left, joined or became a guest', async () => {
      const t = setup();
      await expect(run(t)).rejects.toBeInstanceOf(NotFoundException);

      t.useInvitation(createInvitation(t));
      t.workspaceMembers.findById.mockResolvedValueOnce(null);
      await expect(run(t)).rejects.toBeInstanceOf(NotFoundException);

      t.workspaceMembers.findById.mockResolvedValueOnce(
        WorkspaceMember.createGuest({ workspaceId: WORKSPACE, userId: TARGET }),
      );
      await expect(run(t)).rejects.toBeInstanceOf(ForbiddenException);

      t.addTeamMember(t.target, TeamspaceRole.MEMBER);
      await expect(run(t)).rejects.toBeInstanceOf(ConflictException);
      expect(t.invitations.save).not.toHaveBeenCalled();
    });
  });

  describe('accept and decline', () => {
    const accept = (t: Setup, userId = TARGET) =>
      t.accept.execute(
        new AcceptTeamspaceInvitationCommand('invitation-1', userId),
      );
    const decline = (t: Setup, userId = TARGET) =>
      t.decline.execute(
        new DeclineTeamspaceInvitationCommand('invitation-1', userId),
      );

    it('accepts as a plain member and records it in the same transaction', async () => {
      const t = setup();
      const invitation = t.useInvitation(createInvitation(t));

      await accept(t);

      const [saved, savedContext] = t.members.save.mock.calls[0] as unknown as [
        TeamspaceMember,
        unknown,
      ];
      expect(saved.getWorkspaceMemberId()).toBe(t.target.getId());
      expect(saved.getRoleName()).toBe(TeamspaceRole.MEMBER);
      expect(savedContext).toBe(context);
      expect(invitation.getStatus()).toBe(TeamspaceInvitationStatus.ACCEPTED);
      expect(t.invitations.save).toHaveBeenCalledWith(invitation, context);
      expect(t.activities.create).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: TARGET,
          action: ActivityAction.TEAMSPACE_MEMBER_JOINED,
        }),
        context,
      );
      expectTeamspaceChanged(t);
    });

    it('declines without adding a member', async () => {
      const t = setup();
      const invitation = t.useInvitation(createInvitation(t));

      await decline(t);

      expect(invitation.getStatus()).toBe(TeamspaceInvitationStatus.DECLINED);
      expect(t.members.save).not.toHaveBeenCalled();
      expectTeamspaceChanged(t);
    });

    describe.each([
      ['accept', accept],
      ['decline', decline],
    ])('%s', (_label, run) => {
      it('rejects someone else before locking anything', async () => {
        const t = setup();
        t.useInvitation(createInvitation(t));

        await expect(run(t, OWNER)).rejects.toBeInstanceOf(ForbiddenException);
        await expect(run(t, 'stranger')).rejects.toBeInstanceOf(
          ForbiddenException,
        );
        expect(t.lock.lockForMembershipChange).not.toHaveBeenCalled();
        expect(t.invitations.save).not.toHaveBeenCalled();
      });

      it('rejects an expired invitation and one revoked before the lock', async () => {
        const t = setup();
        t.useInvitation(createInvitation(t, past()));
        await expect(run(t)).rejects.toBeInstanceOf(ConflictException);

        t.useInvitation(createInvitation(t));
        t.invitations.findByIdForUpdate.mockResolvedValue(
          createInvitation(t, soon(), TeamspaceInvitationStatus.REVOKED),
        );
        await expect(run(t)).rejects.toBeInstanceOf(ConflictException);
        expect(t.members.save).not.toHaveBeenCalled();
        expect(t.invitations.save).not.toHaveBeenCalled();
      });

      it('rejects a missing invitation, a deleted teamspace and a recipient who left', async () => {
        const t = setup();
        await expect(run(t)).rejects.toBeInstanceOf(NotFoundException);

        t.useInvitation(createInvitation(t));
        t.invitations.findByIdForUpdate.mockResolvedValue(null);
        await expect(run(t)).rejects.toBeInstanceOf(NotFoundException);

        t.useInvitation(createInvitation(t));
        t.teamspaces.findById.mockResolvedValueOnce(null);
        await expect(run(t)).rejects.toBeInstanceOf(NotFoundException);

        t.lock.lockForMembershipChange.mockImplementation(() => {
          t.people.pop();
          return Promise.resolve();
        });
        await expect(run(t)).rejects.toBeInstanceOf(ForbiddenException);
        expect(t.invitations.save).not.toHaveBeenCalled();
      });
    });

    it('does not add the same member twice', async () => {
      const t = setup();
      t.useInvitation(createInvitation(t));
      t.addTeamMember(t.target, TeamspaceRole.MEMBER);

      await expect(accept(t)).rejects.toBeInstanceOf(ConflictException);
      expect(t.members.save).not.toHaveBeenCalled();
    });
  });

  describe('revoke an invitation', () => {
    const run = (t: Setup) =>
      t.revoke.execute(
        new RevokeTeamspaceInvitationCommand('invitation-1', OWNER),
      );

    it('revokes once and allows the same request again', async () => {
      const t = setup();
      const invitation = t.useInvitation(createInvitation(t));

      await run(t);
      await run(t);

      expect(invitation.getStatus()).toBe(TeamspaceInvitationStatus.REVOKED);
      expect(t.invitations.save).toHaveBeenCalledTimes(1);
      expectTeamspaceChanged(t);
    });

    it('rejects a missing, accepted or expired invitation', async () => {
      const t = setup();
      await expect(run(t)).rejects.toBeInstanceOf(NotFoundException);

      t.useInvitation(
        createInvitation(t, soon(), TeamspaceInvitationStatus.ACCEPTED),
      );
      await expect(run(t)).rejects.toBeInstanceOf(ConflictException);

      t.useInvitation(createInvitation(t, past()));
      await expect(run(t)).rejects.toBeInstanceOf(ConflictException);

      t.invitations.findByIdForUpdate.mockResolvedValue(null);
      await expect(run(t)).rejects.toBeInstanceOf(NotFoundException);
      expect(t.invitations.save).not.toHaveBeenCalled();
    });
  });

  describe('join', () => {
    const run = (t: Setup, userId = TARGET) =>
      t.join.execute(new JoinTeamspaceCommand(t.teamspace.getId(), userId));

    it('joins an open teamspace as a plain member', async () => {
      const t = setup();

      const result = await run(t);

      expect(result.getRoleName()).toBe(TeamspaceRole.MEMBER);
      expect(t.activities.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: ActivityAction.TEAMSPACE_MEMBER_JOINED,
        }),
        context,
      );
      expectTeamspaceChanged(t);
    });

    it('rejects a teamspace made private before the lock', async () => {
      const t = setup();
      t.lock.lockForMembershipChange.mockImplementation(() => {
        t.teamspace.update({ visibility: TeamspaceVisibility.PRIVATE });
        return Promise.resolve();
      });

      await expect(run(t)).rejects.toBeInstanceOf(ForbiddenException);
      expect(t.members.save).not.toHaveBeenCalled();
    });

    it('hides the teamspace from guests and outsiders', async () => {
      const t = setup();
      await expect(run(t, 'stranger')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      t.makeGuest(TARGET);
      await expect(run(t)).rejects.toBeInstanceOf(NotFoundException);
      expect(t.members.save).not.toHaveBeenCalled();
    });

    it('rejects a second join, including one caught by the database', async () => {
      const t = setup();
      await expect(run(t, OWNER)).rejects.toBeInstanceOf(ConflictException);

      t.members.save.mockRejectedValueOnce(
        uniqueViolation('UQ_teamspace_members_teamspace_workspace_member'),
      );
      await expect(run(t)).rejects.toBeInstanceOf(ConflictException);

      const other = new Error('connection lost');
      t.members.save.mockRejectedValueOnce(other);
      await expect(run(t)).rejects.toBe(other);
    });
  });

  describe('invite link', () => {
    const create = (t: Setup, expiresAt?: string, maxUses?: number) =>
      t.createLink.execute(
        new CreateTeamspaceInviteLinkCommand(
          t.teamspace.getId(),
          OWNER,
          expiresAt,
          maxUses,
        ),
      );
    const join = (t: Setup, token: string, userId = TARGET) =>
      t.joinByLink.execute(new JoinTeamspaceByLinkCommand(token, userId));

    it('stores only the token hash and defaults to seven days', async () => {
      const t = setup();
      const before = Date.now();

      const result = await create(t, undefined, 3);

      const saved = t.links.save.mock.calls[0][0];
      const { token } = result as unknown as { token: string };
      expect(saved.getTokenHash()).toBe(hashTeamspaceInviteToken(token));
      expect(saved.getTokenHash()).not.toBe(token);
      expect(saved.getMaxUses()).toBe(3);
      const lifetime = saved.getExpiresAt().getTime() - before;
      expect(lifetime).toBeGreaterThanOrEqual(7 * DAY_MS);
      expect(lifetime).toBeLessThan(8 * DAY_MS);
      expectTeamspaceChanged(t);
    });

    it.each([
      ['a past date', new Date(Date.now() - DAY_MS).toISOString(), 1],
      ['over 30 days', new Date(Date.now() + 31 * DAY_MS).toISOString(), 1],
      ['an invalid date', 'not-a-date', 1],
      ['zero uses', undefined, 0],
      ['over 100 uses', undefined, 101],
      ['a fractional limit', undefined, 1.5],
    ])('rejects %s', async (_label, expiresAt, maxUses) => {
      const t = setup();

      await expect(create(t, expiresAt, maxUses)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(t.links.save).not.toHaveBeenCalled();
    });

    it('lets one person use a single-use link', async () => {
      const t = setup();
      const token = createTeamspaceInviteToken();
      const link = t.useLink(createLink(t, token, { maxUses: 1 }));

      const result = await join(t, token);

      expect(result.getRoleName()).toBe(TeamspaceRole.MEMBER);
      expect(link.getUseCount()).toBe(1);
      expect(t.links.save).toHaveBeenCalledWith(link, context);

      await expect(join(t, token)).rejects.toBeInstanceOf(ConflictException);
      expect(t.members.save).toHaveBeenCalledTimes(1);
      expectTeamspaceChanged(t);
    });

    it('rejects an expired link and one revoked before the lock', async () => {
      const t = setup();
      const token = createTeamspaceInviteToken();
      t.useLink(createLink(t, token, { expiresAt: past() }));
      await expect(join(t, token)).rejects.toBeInstanceOf(ConflictException);

      const link = t.useLink(createLink(t, token));
      t.lock.lockForMembershipChange.mockImplementation(() => {
        link.revoke();
        return Promise.resolve();
      });
      await expect(join(t, token)).rejects.toBeInstanceOf(ConflictException);
      expect(t.members.save).not.toHaveBeenCalled();
    });

    it('rejects an invalid or unknown token and a link for another token', async () => {
      const t = setup();
      const token = createTeamspaceInviteToken();
      await expect(join(t, 'invalid')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(t.links.findByTokenHash).not.toHaveBeenCalled();
      await expect(join(t, token)).rejects.toBeInstanceOf(NotFoundException);

      t.useLink(createLink(t, createTeamspaceInviteToken()));
      await expect(join(t, token)).rejects.toBeInstanceOf(NotFoundException);
      expect(t.members.save).not.toHaveBeenCalled();
    });

    it('does not use up the link for guests, outsiders or existing members', async () => {
      const t = setup();
      const token = createTeamspaceInviteToken();
      const link = t.useLink(createLink(t, token));
      await expect(join(t, token, 'stranger')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(join(t, token, OWNER)).rejects.toBeInstanceOf(
        ConflictException,
      );
      t.makeGuest(TARGET);
      await expect(join(t, token)).rejects.toBeInstanceOf(ForbiddenException);
      expect(link.getUseCount()).toBe(0);
      expect(t.members.save).not.toHaveBeenCalled();
    });

    it('revokes a link only in its own teamspace', async () => {
      const t = setup();
      const run = () =>
        t.revokeLink.execute(
          new RevokeTeamspaceInviteLinkCommand(
            t.teamspace.getId(),
            'link-1',
            OWNER,
          ),
        );
      t.links.findByIdForUpdate.mockResolvedValueOnce(
        TeamspaceInviteLink.create({
          teamspaceId: 'other-teamspace',
          tokenHash: 'hash',
          createdBy: OWNER,
          expiresAt: soon(),
          maxUses: null,
        }),
      );
      await expect(run()).rejects.toBeInstanceOf(NotFoundException);
      expect(t.links.save).not.toHaveBeenCalled();

      const link = t.useLink(createLink(t, createTeamspaceInviteToken()));
      await run();
      expect(link.getStatus()).toBe('REVOKED');
      expect(t.links.save).toHaveBeenCalledWith(link, context);
      expectTeamspaceChanged(t);
    });
  });

  describe('remove a member', () => {
    const run = (t: Setup, member: TeamspaceMember) =>
      t.remove.execute(
        new RemoveTeamspaceMemberCommand(
          t.teamspace.getId(),
          member.getId(),
          OWNER,
        ),
      );

    it('removes a member and records it', async () => {
      const t = setup();
      const member = t.addTeamMember(t.target, TeamspaceRole.MEMBER);

      await run(t, member);

      expect(t.members.deleteById).toHaveBeenCalledWith(
        member.getId(),
        context,
      );
      expect(t.activities.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: ActivityAction.TEAMSPACE_MEMBER_REMOVED,
          metadata: { workspaceMemberId: t.target.getId() },
        }),
        context,
      );
      expectTeamspaceChanged(t);
      expect(realtime.revalidateUser).toHaveBeenCalledWith(
        t.target.getUserId(),
      );
    });

    it('keeps the last owner but allows removing one of two', async () => {
      const t = setup();
      await expect(run(t, t.teamMembers[0])).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(t.members.deleteById).not.toHaveBeenCalled();

      const second = t.addTeamMember(t.target, TeamspaceRole.OWNER);
      await run(t, second);
      expect(t.members.deleteById).toHaveBeenCalledWith(
        second.getId(),
        context,
      );
    });

    it('rejects a member of another teamspace or one already removed', async () => {
      const t = setup();
      const other = TeamspaceMember.create({
        teamspaceId: 'other-teamspace',
        workspaceMemberId: t.target.getId(),
      });
      t.teamMembers.push(other);
      await expect(run(t, other)).rejects.toBeInstanceOf(NotFoundException);
      expect(t.members.deleteById).not.toHaveBeenCalled();

      t.teamMembers.pop();
      const member = t.addTeamMember(t.target, TeamspaceRole.MEMBER);
      t.members.deleteById.mockResolvedValue(false);
      await expect(run(t, member)).rejects.toBeInstanceOf(NotFoundException);
      expect(t.activities.create).not.toHaveBeenCalled();
    });
  });

  describe('settings', () => {
    const update = (
      t: Setup,
      name?: string | null,
      description?: string | null,
      icon?: string | null,
    ) =>
      t.update.execute(
        new UpdateTeamspaceCommand(
          t.teamspace.getId(),
          OWNER,
          name,
          description,
          icon,
        ),
      );

    it('records only the fields that changed', async () => {
      const t = setup();

      const result = await update(t, ' Product ', 'Roadmap');

      expect(result.name).toBe('Product');
      expect(t.activities.create).toHaveBeenCalledTimes(1);
      expect(t.activities.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: ActivityAction.TEAMSPACE_UPDATED,
          metadata: { fields: ['description'] },
        }),
        context,
      );
      expectTeamspaceChanged(t);
    });

    it('records nothing when the values stay the same', async () => {
      const t = setup();

      await update(t, 'Product');

      expect(t.teamspaces.save).toHaveBeenCalledTimes(1);
      expect(t.activities.create).not.toHaveBeenCalled();
    });

    it('rejects an empty name or an empty update', async () => {
      const t = setup();

      await expect(update(t, ' ')).rejects.toBeInstanceOf(BadRequestException);
      await expect(update(t, null)).rejects.toBeInstanceOf(BadRequestException);
      await expect(update(t)).rejects.toBeInstanceOf(BadRequestException);
      expect(t.teamspaces.save).not.toHaveBeenCalled();
    });

    it('changes visibility and rejects an unknown value', async () => {
      const t = setup();
      const run = (visibility: TeamspaceVisibility) =>
        t.settings.execute(
          new UpdateTeamspaceJoinSettingsCommand(
            t.teamspace.getId(),
            visibility,
            OWNER,
          ),
        );

      await expect(run('SECRET' as never)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(t.teamspaces.save).not.toHaveBeenCalled();

      await run(TeamspaceVisibility.PRIVATE);
      expect(t.teamspace.getVisibility()).toBe(TeamspaceVisibility.PRIVATE);
      expect(t.teamspaces.save).toHaveBeenCalledWith(t.teamspace, context);
      expectTeamspaceChanged(t);
    });
  });

  describe('create', () => {
    const run = (t: Setup, userId = TARGET) =>
      t.create.execute(
        new CreateTeamspaceCommand(userId, WORKSPACE, 'Design Team'),
      );

    it('checks the plan after locking and makes the creator the owner', async () => {
      const t = setup();

      const result = await run(t);

      expect(t.entitlements.assertWithinLimit).toHaveBeenCalledWith(
        WORKSPACE,
        BillingFeatureCode.MAX_TEAMSPACES,
        1,
        context,
      );
      expect(t.lock.lockForCreation.mock.invocationCallOrder[0]).toBeLessThan(
        t.entitlements.assertWithinLimit.mock.invocationCallOrder[0],
      );
      const member = t.members.save.mock.calls[0][0];
      expect(member.getTeamspaceId()).toBe(result.id);
      expect(member.getWorkspaceMemberId()).toBe(t.target.getId());
      expect(member.getRoleName()).toBe(TeamspaceRole.OWNER);
      expect(realtime.publish).toHaveBeenCalledWith(
        expect.stringMatching(/^workspace:/),
        expect.objectContaining({ type: 'teamspace.changed' }),
      );
    });

    it('uses another slug when the first is taken', async () => {
      const t = setup();
      t.teamspaces.existsBySlug.mockResolvedValue(true);

      await run(t);

      expect(t.teamspaces.save.mock.calls[0][0].getSlug()).toMatch(
        /^design-team-.+/,
      );
    });

    it('creates nothing for guests, outsiders or a full plan', async () => {
      const t = setup();
      await expect(run(t, 'stranger')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      t.entitlements.assertWithinLimit.mockRejectedValue(
        new ForbiddenException('limit'),
      );
      await expect(run(t)).rejects.toThrow('limit');
      t.makeGuest(TARGET);
      await expect(run(t)).rejects.toThrow('not a member');
      expect(t.teamspaces.save).not.toHaveBeenCalled();
    });

    it('rejects someone who leaves before the lock', async () => {
      const t = setup();
      t.lock.lockForCreation.mockImplementation(() => {
        t.people.pop();
        return Promise.resolve();
      });

      await expect(run(t)).rejects.toBeInstanceOf(ForbiddenException);
      expect(t.teamspaces.save).not.toHaveBeenCalled();
    });

    it('reports a duplicate slug from the database but keeps other errors', async () => {
      const t = setup();
      t.teamspaces.save.mockRejectedValueOnce(
        uniqueViolation('UQ_teamspaces_workspace_slug'),
      );
      await expect(run(t)).rejects.toBeInstanceOf(ConflictException);

      const other = uniqueViolation('UQ_other');
      t.teamspaces.save.mockRejectedValueOnce(other);
      await expect(run(t)).rejects.toBe(other);
    });
  });
});
