import { WorkspaceInviteStatus } from '../../enums/workspace-invite-status.enum';
import { WorkspaceInviteType } from '../../enums/workspace-invite-type.enum';
import { WorkspaceRole } from '../../enums/workspace-role.enum';
import { WorkspaceInvite } from './workspace-invite.aggregate';

const PAST = new Date('2026-01-01T00:00:00Z');
const FUTURE = new Date('2026-02-01T00:00:00Z');

const base = {
  workspaceId: 'workspace-1',
  roleName: WorkspaceRole.MEMBER,
  invitedBy: 'owner-1',
  expiresAt: PAST,
};

describe('WorkspaceInvite', () => {
  it('creates a single-use email invite with its own token', () => {
    const create = () =>
      WorkspaceInvite.createEmail({
        ...base,
        userId: null,
        email: 'guest@example.com',
      });
    const invite = create();

    expect(invite.getType()).toBe(WorkspaceInviteType.EMAIL);
    expect(invite.getStatus()).toBe(WorkspaceInviteStatus.PENDING);
    expect(invite.getMaxUses()).toBe(1);
    expect(invite.getUsedCount()).toBe(0);
    expect(invite.getToken()).not.toBe(create().getToken());
  });

  it('closes an email invite for the user who accepted it', () => {
    const invite = WorkspaceInvite.createEmail({
      ...base,
      userId: null,
      email: 'guest@example.com',
    });

    invite.accept('guest-1', FUTURE);

    expect(invite.getStatus()).toBe(WorkspaceInviteStatus.ACCEPTED);
    expect(invite.getUserId()).toBe('guest-1');
    expect(invite.getAcceptedAt()).toBe(FUTURE);
    expect(invite.getUsedCount()).toBe(1);
  });

  it('expires a limited link only after its last use', () => {
    const invite = WorkspaceInvite.createLink({ ...base, maxUses: 2 });

    invite.accept('user-1', FUTURE);
    expect(invite.getStatus()).toBe(WorkspaceInviteStatus.PENDING);

    invite.accept('user-2', FUTURE);
    expect(invite.getStatus()).toBe(WorkspaceInviteStatus.EXPIRED);
    expect(invite.getUsedCount()).toBe(2);
    expect(invite.getUserId()).toBeNull();
  });

  it('keeps an unlimited link open', () => {
    const invite = WorkspaceInvite.createLink({ ...base, maxUses: null });

    invite.accept('user-1', FUTURE);
    invite.accept('user-2', FUTURE);

    expect(invite.getStatus()).toBe(WorkspaceInviteStatus.PENDING);
  });

  it('renews an expired invite without changing its token', () => {
    const invite = WorkspaceInvite.restore({
      ...base,
      id: 'invite-1',
      email: 'guest@example.com',
      type: WorkspaceInviteType.EMAIL,
      token: 'token-1',
      status: WorkspaceInviteStatus.EXPIRED,
      usedCount: 0,
      createdAt: PAST,
      updatedAt: PAST,
    });

    invite.renew(FUTURE);

    expect(invite.getStatus()).toBe(WorkspaceInviteStatus.PENDING);
    expect(invite.getExpiresAt()).toBe(FUTURE);
    expect(invite.getToken()).toBe('token-1');
    expect(invite.getUpdatedAt().getTime()).toBeGreaterThan(PAST.getTime());
  });

  it.each([
    ['markRevoked' as const, WorkspaceInviteStatus.REVOKED],
    ['markDeclined' as const, WorkspaceInviteStatus.DECLINED],
  ])('%s closes the invite', (method, status) => {
    const invite = WorkspaceInvite.createLink({ ...base, maxUses: null });

    invite[method]();

    expect(invite.getStatus()).toBe(status);
  });
});
