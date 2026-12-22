import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { PermissionGuard } from 'src/common/guard/permission.guard';
import { TypeOrmUnitOfWork } from 'src/common/helper/unit-work.typeorm';
import { WorkspaceResolverService } from 'src/common/services/workspace-resolver.service';
import {
  addWorkspaceMember,
  createPage,
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';
import { PageOrmEntity } from 'src/modules/content/infrastructure/persistence/typeorm/entities/page.orm-entity';
import { TypeOrmPageShareRepository } from 'src/modules/content/infrastructure/persistence/typeorm/repositories/typeorm-page-share.repository';
import { TypeOrmPageRepository } from 'src/modules/content/infrastructure/persistence/typeorm/repositories/typeorm-page.repository';
import type { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { createAuthorizationService } from 'src/modules/permission/authorization.fixture';
import {
  PERMISSIONS,
  type PermissionCode,
} from 'src/modules/permission/domain/permissions/permission-code';
import { RestoreWorkspaceCommand } from './application/commands/workspace/restore-workspace/restore-workspace.command';
import { RestoreWorkspaceHandler } from './application/commands/workspace/restore-workspace/restore-workspace.handler';
import { SoftDeleteWorkspaceCommand } from './application/commands/workspace/soft-delete-workspace/soft-delete-workspace.command';
import { SoftDeleteWorkspaceHandler } from './application/commands/workspace/soft-delete-workspace/soft-delete-workspace.handler';
import { AcceptWorkspaceInviteCommand } from './application/commands/workspace-invite/accept-workspace-invite/accept-workspace-invite.command';
import { AcceptWorkspaceInviteHandler } from './application/commands/workspace-invite/accept-workspace-invite/accept-workspace-invite.handler';
import { WorkspaceInviteOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace-invite.orm-entity';
import { WorkspaceMemberOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace-member.orm-entity';
import { WorkspaceOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace.orm-entity';
import { TypeOrmWorkspaceInviteRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace-invite.repository';
import { TypeOrmWorkspaceMemberRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace-member.repository';
import { TypeOrmWorkspaceRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace.repository';
import { WorkspacesController } from './presentation/http/controllers/workspace.controller';

describe('A workspace in the trash', () => {
  const done = () => Promise.resolve();
  const realtime = { publish: jest.fn() } as never;
  const activities = { create: done } as never;
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let ownerId: string;
  let memberId: string;
  let guestId: string;
  let strangerId: string;
  let workspaceId: string;
  let pageId: string;
  let shareLinkId: string;
  let authorization: AuthorizationService;
  let guard: PermissionGuard;
  let pages: TypeOrmPageRepository;
  let shares: TypeOrmPageShareRepository;
  let accept: AcceptWorkspaceInviteHandler;
  let softDelete: SoftDeleteWorkspaceHandler;
  let restore: RestoreWorkspaceHandler;

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect();
    ownerId = await createUser(db, 'owner');
    memberId = await createUser(db, 'member');
    guestId = await createUser(db, 'guest');
    strangerId = await createUser(db, 'stranger');

    const uow = new TypeOrmUnitOfWork(db);
    const memberRows = db.getRepository(WorkspaceMemberOrmEntity);
    const workspaces = new TypeOrmWorkspaceRepository(
      db.getRepository(WorkspaceOrmEntity),
      memberRows,
      db,
    );
    authorization = createAuthorizationService(db, {
      verify: (linkId) => ({ linkId }),
    });
    guard = new PermissionGuard(
      new Reflector(),
      new WorkspaceResolverService(db),
      authorization,
    );
    pages = new TypeOrmPageRepository(db.getRepository(PageOrmEntity), {
      notify: jest.fn(),
    });
    shares = new TypeOrmPageShareRepository(db);
    accept = new AcceptWorkspaceInviteHandler(
      new TypeOrmWorkspaceInviteRepository(
        db.getRepository(WorkspaceInviteOrmEntity),
      ),
      new TypeOrmWorkspaceMemberRepository(memberRows, db),
      { findUserById: (id: string) => Promise.resolve({ id }) } as never,
      { updateInviteNotificationStatus: done } as never,
      uow,
      activities,
      { assertWithinLimit: done } as never,
      realtime,
      workspaces,
    );
    softDelete = new SoftDeleteWorkspaceHandler(
      workspaces,
      activities,
      { handleWorkspaceDeleted: done } as never,
      realtime,
    );
    restore = new RestoreWorkspaceHandler(workspaces, activities, uow, {
      assertCanRestore: done,
    } as never);
  }, 90000);

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  beforeEach(async () => {
    const slug = `trash-${randomUUID()}`;
    workspaceId = await createWorkspace(db, ownerId, slug);
    await addWorkspaceMember(db, workspaceId, memberId, 'MEMBER');
    await db.query(
      `INSERT INTO workspace_members (workspace_id, user_id, membership_type, role_name)
       VALUES ($1, $2, 'GUEST', NULL)`,
      [workspaceId, guestId],
    );
    pageId = await createPage(db, workspaceId, ownerId, slug);
    await db.query(
      `INSERT INTO page_shares (id, page_id, user_id, access_level, created_by, status)
       VALUES ($1, $2, $3, 'EDITOR', $4, 'ACCEPTED')`,
      [randomUUID(), pageId, guestId, ownerId],
    );
    await db.query(
      `INSERT INTO page_share_settings (id, page_id, link_access_level) VALUES ($1, $2, 'EDITOR')`,
      [randomUUID(), pageId],
    );
    shareLinkId = randomUUID();
    await db.query(
      `INSERT INTO page_share_links (id, page_id, token_hash, created_by) VALUES ($1, $2, $3, $4)`,
      [shareLinkId, pageId, shareLinkId.replaceAll('-', ''), ownerId],
    );
  });

  const moveToTrash = () =>
    softDelete.execute(new SoftDeleteWorkspaceCommand(ownerId, workspaceId));

  const canUsePage = async (permission: PermissionCode) => {
    const allowed = (userId: string, shareToken?: string) =>
      authorization.authorize({
        userId,
        permissions: [permission],
        target: { type: 'page', id: pageId },
        shareToken,
      });
    return {
      member: await allowed(memberId),
      sharedWith: await allowed(guestId),
      linkHolder: await allowed(strangerId, shareLinkId),
    };
  };

  const callAs = (
    action:
      | 'restoreWorkspace'
      | 'permanentlyDeleteWorkspace'
      | 'updateWorkspace',
    userId = ownerId,
  ) =>
    guard.canActivate({
      getHandler: () =>
        Object.getOwnPropertyDescriptor(WorkspacesController.prototype, action)!
          .value as () => unknown,
      getClass: () => WorkspacesController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: userId }, params: { workspaceId } }),
      }),
    } as unknown as ExecutionContext);

  it.each([PERMISSIONS.PAGE_READ, PERMISSIONS.PAGE_UPDATE])(
    'closes its pages to everyone and opens them again on restore: %s',
    async (permission) => {
      const everyone = { member: true, sharedWith: true, linkHolder: true };
      const nobody = { member: false, sharedWith: false, linkHolder: false };
      expect(await canUsePage(permission)).toEqual(everyone);

      await moveToTrash();
      expect(await canUsePage(permission)).toEqual(nobody);

      await restore.execute(new RestoreWorkspaceCommand(ownerId, workspaceId));
      expect(await canUsePage(permission)).toEqual(everyone);
    },
  );

  it('lets only the owner restore it or delete it permanently', async () => {
    await expect(callAs('updateWorkspace')).resolves.toBe(true);

    await moveToTrash();

    await expect(callAs('updateWorkspace')).rejects.toThrow(ForbiddenException);
    await expect(callAs('restoreWorkspace')).resolves.toBe(true);
    await expect(callAs('permanentlyDeleteWorkspace')).resolves.toBe(true);
    await expect(callAs('restoreWorkspace', memberId)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('leaves its pages out of the personal lists', async () => {
    const listed = async () => ({
      workspacePages: (
        await pages.findAccessibleByWorkspace(workspaceId, memberId)
      ).length,
      sharedWithMe: (await shares.findByUserId(guestId)).filter(
        (share) => share.getPageId() === pageId,
      ).length,
    });
    expect(await listed()).toEqual({ workspacePages: 1, sharedWithMe: 1 });

    await moveToTrash();

    expect(await listed()).toEqual({ workspacePages: 0, sharedWithMe: 0 });
  });

  it('refuses an invitation sent before it was deleted', async () => {
    const token = randomUUID();
    await db.query(
      `INSERT INTO workspace_invites (workspace_id, email, invited_by, token, expires_at, max_uses)
       VALUES ($1, 'stranger@example.test', $2, $3, now() + interval '7 days', 1)`,
      [workspaceId, ownerId, token],
    );
    const join = () =>
      accept.execute(
        new AcceptWorkspaceInviteCommand(
          token,
          strangerId,
          'stranger@example.test',
        ),
      );
    const joined = async () =>
      (
        await db.query<unknown[]>(
          `SELECT 1 FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`,
          [workspaceId, strangerId],
        )
      ).length;

    await moveToTrash();
    await expect(join()).rejects.toThrow('Workspace not found');
    expect(await joined()).toBe(0);

    await restore.execute(new RestoreWorkspaceCommand(ownerId, workspaceId));
    await join();
    expect(await joined()).toBe(1);
  });
});
