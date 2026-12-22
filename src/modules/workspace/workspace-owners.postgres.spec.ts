import { DataSource } from 'typeorm';

import { TypeOrmUnitOfWork } from 'src/common/helper/unit-work.typeorm';
import {
  addWorkspaceMember,
  createUser,
  createWorkspace,
  EphemeralPostgres,
} from 'src/database/ephemeral-postgres.fixture';
import { DeleteWorkspaceMemberCommand } from './application/commands/workspace-member/delete-workspace-member/delete-workspace-member.command';
import { DeleteWorkspaceMemberHandler } from './application/commands/workspace-member/delete-workspace-member/delete-workspace-member.handler';
import { UpdateWorkspaceMemberRoleCommand } from './application/commands/workspace-member/update-workspace-member-role/update-workspace-member-role.command';
import { UpdateWorkspaceMemberRoleHandler } from './application/commands/workspace-member/update-workspace-member-role/update-workspace-member-role.handler';
import { WorkspaceSoftDeleteService } from './application/services/workspace-soft-delete.service';
import { WorkspaceRole } from './domain/enums/workspace-role.enum';
import { WorkspaceMemberOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace-member.orm-entity';
import { WorkspaceOrmEntity } from './infrastructure/persistence/typeorm/entities/workspace.orm-entity';
import { TypeOrmWorkspaceMemberRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace-member.repository';
import { TypeOrmWorkspaceRepository } from './infrastructure/persistence/typeorm/repositories/typeorm-workspace.repository';

const ROUNDS = 5;

describe('Workspace owners changed at the same time', () => {
  const done = () => Promise.resolve();
  const realtime = {
    publish: jest.fn(),
    evict: jest.fn(),
    revalidateUser: jest.fn(),
  } as never;
  const activities = { create: done } as never;
  const subscriptions = {
    handleBillingContactLeft: done,
    handleWorkspaceDeleted: done,
  } as never;
  let cluster: EphemeralPostgres;
  let db: DataSource;
  let first: string;
  let second: string;
  let changeRole: UpdateWorkspaceMemberRoleHandler;
  let removeMember: DeleteWorkspaceMemberHandler;

  beforeAll(async () => {
    cluster = await EphemeralPostgres.start();
    db = await cluster.connect();
    first = await createUser(db, 'first');
    second = await createUser(db, 'second');

    const uow = new TypeOrmUnitOfWork(db);
    const memberRows = db.getRepository(WorkspaceMemberOrmEntity);
    const members = new TypeOrmWorkspaceMemberRepository(memberRows, db);
    const workspaces = new TypeOrmWorkspaceRepository(
      db.getRepository(WorkspaceOrmEntity),
      memberRows,
      db,
    );
    changeRole = new UpdateWorkspaceMemberRoleHandler(
      members,
      uow,
      activities,
      subscriptions,
      realtime,
    );
    removeMember = new DeleteWorkspaceMemberHandler(
      members,
      workspaces,
      { assertCanRemoveWorkspaceMember: done } as never,
      { removeSharesOf: () => Promise.resolve([]) } as never,
      uow,
      activities,
      { getLastActiveWorkspace: () => Promise.resolve(null) } as never,
      new WorkspaceSoftDeleteService(workspaces, subscriptions),
      subscriptions,
      {} as never,
      realtime,
    );
  }, 90000);

  afterAll(async () => {
    await db?.destroy();
    cluster?.stop();
  }, 30000);

  async function workspaceWithTwoOwners(slug: string): Promise<string> {
    const workspaceId = await createWorkspace(db, first, slug);
    await addWorkspaceMember(db, workspaceId, second, 'OWNER');
    return workspaceId;
  }

  async function stateOf(workspaceId: string) {
    const [state] = await db.query<
      [{ owners: number; members: number; deleted: boolean }]
    >(
      `SELECT count(member.id) FILTER (WHERE member.role_name = 'OWNER')::int AS owners,
              count(member.id)::int AS members,
              workspace.deleted_at IS NOT NULL AS deleted
         FROM workspaces workspace
         LEFT JOIN workspace_members member ON member.workspace_id = workspace.id
        WHERE workspace.id = $1
        GROUP BY workspace.id`,
      [workspaceId],
    );
    return state;
  }

  const demote = (workspaceId: string, target: string, actor: string) =>
    changeRole.execute(
      new UpdateWorkspaceMemberRoleCommand(
        workspaceId,
        target,
        WorkspaceRole.MEMBER,
        actor,
      ),
    );

  const leave = (workspaceId: string, userId: string) =>
    removeMember.execute(
      new DeleteWorkspaceMemberCommand(workspaceId, userId, userId),
    );

  const succeeded = (results: PromiseSettledResult<void>[]) =>
    results.filter(({ status }) => status === 'fulfilled').length;

  it('keeps one owner when two owners demote each other', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const workspaceId = await workspaceWithTwoOwners(`each-other-${round}`);

      const results = await Promise.allSettled([
        demote(workspaceId, second, first),
        demote(workspaceId, first, second),
      ]);

      expect(succeeded(results)).toBe(1);
      expect(await stateOf(workspaceId)).toEqual({
        owners: 1,
        members: 2,
        deleted: false,
      });
    }
  });

  it('keeps one owner when two owners step down', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const workspaceId = await workspaceWithTwoOwners(`step-down-${round}`);

      const results = await Promise.allSettled([
        demote(workspaceId, first, first),
        demote(workspaceId, second, second),
      ]);

      expect(succeeded(results)).toBe(1);
      expect((await stateOf(workspaceId)).owners).toBe(1);
    }
  });

  it('moves the workspace to the trash when both owners leave', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const workspaceId = await workspaceWithTwoOwners(`leave-${round}`);

      const results = await Promise.allSettled([
        leave(workspaceId, first),
        leave(workspaceId, second),
      ]);

      expect(succeeded(results)).toBe(2);
      expect(await stateOf(workspaceId)).toEqual({
        owners: 1,
        members: 1,
        deleted: true,
      });
    }
  });

  it('refuses to demote the only owner', async () => {
    const workspaceId = await createWorkspace(db, first, 'single-owner');

    await expect(demote(workspaceId, first, first)).rejects.toThrow(
      'Cannot change role of the last owner in the workspace',
    );
    expect((await stateOf(workspaceId)).owners).toBe(1);
  });
});
