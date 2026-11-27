import { ResourceAccessLevel } from 'src/modules/content/domain/constants/resource-access-level.constant';
import { WorkspaceMembershipType } from 'src/modules/workspace/domain/enums/workspace-membership-type.enum';
import { WorkspaceRole } from 'src/modules/workspace/domain/enums/workspace-role.enum';

import { PERMISSIONS } from '../../domain/permissions/permission-code';
import { AuthorizationService } from './authorization.service';

type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

describe('AuthorizationService on a locked page', () => {
  let isWorkspaceMember: boolean;
  let sharedAccessLevel: ResourceAccessLevel | null;
  let shareLink: { authorize: jest.Mock };
  let service: AuthorizationService;

  beforeEach(() => {
    isWorkspaceMember = true;
    sharedAccessLevel = null;
    shareLink = { authorize: jest.fn().mockResolvedValue(true) };
    const context = {
      pageId: 'page',
      workspaceId: 'workspace',
      teamspaceId: null,
      isLocked: true,
    };

    service = new AuthorizationService(
      {
        findMembership: jest.fn(() =>
          Promise.resolve(
            isWorkspaceMember
              ? {
                  workspaceId: 'workspace',
                  userId: 'member',
                  membershipType: WorkspaceMembershipType.MEMBER,
                  role: WorkspaceRole.MEMBER,
                }
              : null,
          ),
        ),
      },
      {
        findTeamspace: jest.fn(),
        findMembership: jest.fn(),
      } as never,
      {
        findPageContext: jest.fn(() => Promise.resolve(context)),
        findPageBlockContext: jest.fn(() => Promise.resolve(context)),
      },
      {
        findEffectiveShare: jest.fn(() =>
          Promise.resolve(
            sharedAccessLevel && {
              shareId: 'share',
              sharedPageId: 'page',
              accessLevel: sharedAccessLevel,
            },
          ),
        ),
      },
      {
        findByPageId: jest.fn(() => Promise.resolve(null)),
      },
      shareLink,
    );
  });

  const can = (
    permission: Permission,
    options: {
      block?: boolean;
      shareToken?: string;
      ignorePageLock?: boolean;
    } = {},
  ) =>
    service.authorize({
      userId: 'member',
      permissions: [permission],
      target: { type: options.block ? 'pageBlock' : 'page', id: 'page' },
      shareToken: options.shareToken,
      ignorePageLock: options.ignorePageLock,
    });

  it('blocks content writes for a member who could otherwise edit', async () => {
    await expect(can(PERMISSIONS.PAGE_UPDATE)).resolves.toBe(false);
    await expect(can(PERMISSIONS.PAGE_BLOCK_CREATE)).resolves.toBe(false);
    await expect(
      can(PERMISSIONS.PAGE_BLOCK_UPDATE, { block: true }),
    ).resolves.toBe(false);
    await expect(can(PERMISSIONS.PAGE_BLOCK_DELETE)).resolves.toBe(false);
    await expect(can(PERMISSIONS.DATABASE_UPDATE)).resolves.toBe(false);
  });

  it('still allows reading, commenting, sharing and unlocking', async () => {
    await expect(can(PERMISSIONS.PAGE_READ)).resolves.toBe(true);
    await expect(
      can(PERMISSIONS.PAGE_BLOCK_READ, { block: true }),
    ).resolves.toBe(true);
    await expect(can(PERMISSIONS.PAGE_COMMENT_CREATE)).resolves.toBe(true);
    await expect(can(PERMISSIONS.PAGE_SHARE_ADD)).resolves.toBe(true);
    await expect(can(PERMISSIONS.PAGE_LOCK)).resolves.toBe(true);
  });

  it('lets a caller that ignores the lock see the underlying access', async () => {
    await expect(
      can(PERMISSIONS.PAGE_UPDATE, { ignorePageLock: true }),
    ).resolves.toBe(true);
  });

  it('blocks an editor share link as well', async () => {
    isWorkspaceMember = false;

    await expect(
      can(PERMISSIONS.PAGE_BLOCK_UPDATE, { shareToken: 'token' }),
    ).resolves.toBe(false);
    expect(shareLink.authorize).not.toHaveBeenCalled();
  });

  it('does not let a page EDITOR lock or unlock, but FULL_ACCESS can', async () => {
    isWorkspaceMember = false;
    sharedAccessLevel = ResourceAccessLevel.EDITOR;

    await expect(can(PERMISSIONS.PAGE_LOCK)).resolves.toBe(false);

    sharedAccessLevel = ResourceAccessLevel.FULL_ACCESS;

    await expect(can(PERMISSIONS.PAGE_LOCK)).resolves.toBe(true);
  });
});
