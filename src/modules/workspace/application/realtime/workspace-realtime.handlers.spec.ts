import { Workspace } from 'src/modules/workspace/domain/aggregates/workspace/workspace.aggregate';
import { WorkspaceLayoutMode } from 'src/modules/workspace/domain/enums/workspace-layout-mode.enum';
import { WorkspaceRole } from 'src/modules/workspace/domain/enums/workspace-role.enum';

import { AddWorkspaceMemberCommand } from '../commands/workspace-member/add-workspace-member/add-workspace-member.command';
import { AddWorkspaceMemberHandler } from '../commands/workspace-member/add-workspace-member/add-workspace-member.handler';
import { UpdateWorkspaceLayoutModeCommand } from '../commands/workspace/update-workspace-layout-mode/update-workspace-layout-mode.command';
import { UpdateWorkspaceLayoutModeHandler } from '../commands/workspace/update-workspace-layout-mode/update-workspace-layout-mode.handler';

const changed = { type: 'workspace.changed', payload: { workspaceId: 'ws' } };

describe('workspace realtime handlers', () => {
  const realtime = { publish: jest.fn(), evict: jest.fn() };

  beforeEach(() => jest.clearAllMocks());

  it('tells the workspace and the added user that membership changed', async () => {
    const members = {
      findByWorkspaceAndUser: jest.fn().mockResolvedValue(null),
      save: jest.fn((member: unknown) => Promise.resolve(member)),
    };
    const handler = new AddWorkspaceMemberHandler(
      members as never,
      {
        runInTransaction: (work: (tx: unknown) => unknown) => work('tx'),
      } as never,
      { create: jest.fn() } as never,
      { assertWithinLimit: jest.fn() } as never,
      realtime as never,
    );

    await handler.execute(
      new AddWorkspaceMemberCommand(
        'ws',
        'user-b',
        WorkspaceRole.MEMBER,
        'owner',
      ),
    );

    expect(realtime.publish.mock.calls).toEqual([
      ['workspace:ws', changed],
      ['user:user-b', changed],
    ]);
  });

  it('tells the workspace after the layout mode is saved', async () => {
    const workspace = Workspace.create({
      id: 'ws',
      name: 'Team',
      slug: 'team',
    });
    const handler = new UpdateWorkspaceLayoutModeHandler(
      {
        findByUserIdAndWorkspaceId: jest.fn().mockResolvedValue(workspace),
        save: jest.fn().mockResolvedValue(workspace),
      } as never,
      realtime as never,
    );

    await handler.execute(
      new UpdateWorkspaceLayoutModeCommand('owner', 'ws', {
        layoutMode: Object.values(WorkspaceLayoutMode)[0],
      }),
    );

    expect(realtime.publish).toHaveBeenCalledWith('workspace:ws', changed);
  });

  it('publishes nothing when the workspace is missing', async () => {
    const handler = new UpdateWorkspaceLayoutModeHandler(
      {
        findByUserIdAndWorkspaceId: jest.fn().mockResolvedValue(null),
      } as never,
      realtime as never,
    );

    await expect(
      handler.execute(
        new UpdateWorkspaceLayoutModeCommand('owner', 'ws', {
          layoutMode: Object.values(WorkspaceLayoutMode)[0],
        }),
      ),
    ).rejects.toThrow('Workspace not found');
    expect(realtime.publish).not.toHaveBeenCalled();
  });
});
