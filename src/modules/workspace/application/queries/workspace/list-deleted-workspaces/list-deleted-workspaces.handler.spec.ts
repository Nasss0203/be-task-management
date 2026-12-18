import { WorkspaceRole } from 'src/modules/workspace/domain/enums/workspace-role.enum';
import { ListDeletedWorkspacesHandler } from './list-deleted-workspaces.handler';
import { ListDeletedWorkspacesQuery } from './list-deleted-workspaces.query';

const deletedWorkspace = (id: string) => ({
  getId: () => id,
  getName: () => id,
  getSlug: () => id,
  getIcon: () => null,
  getLayoutMode: () => 'DEFAULT',
  getCreatedAt: () => new Date(0),
  getUpdatedAt: () => new Date(0),
  getDeletedAt: () => new Date(0),
  getDeletedBy: () => 'owner-1',
  getCreatedBy: () => 'owner-1',
});

describe('ListDeletedWorkspacesHandler', () => {
  it('returns the role of the caller in each deleted workspace', async () => {
    const workspaces = {
      findDeletedByUserId: jest
        .fn()
        .mockResolvedValue([
          deletedWorkspace('ws-1'),
          deletedWorkspace('ws-2'),
        ]),
    };
    const members = {
      findByWorkspaceAndUser: jest.fn((workspaceId: string) =>
        Promise.resolve(
          workspaceId === 'ws-1'
            ? { getRole: () => WorkspaceRole.OWNER }
            : { getRole: () => WorkspaceRole.MEMBER },
        ),
      ),
    };
    const handler = new ListDeletedWorkspacesHandler(
      workspaces as never,
      members as never,
    );

    const result = await handler.execute(
      new ListDeletedWorkspacesQuery('user-1'),
    );

    expect(result.map(({ id, role }) => ({ id, role }))).toEqual([
      { id: 'ws-1', role: WorkspaceRole.OWNER },
      { id: 'ws-2', role: WorkspaceRole.MEMBER },
    ]);
    expect(members.findByWorkspaceAndUser).toHaveBeenCalledWith(
      'ws-1',
      'user-1',
    );
  });
});
