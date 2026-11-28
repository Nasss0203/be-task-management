import { NotFoundException } from '@nestjs/common';

import type { AdminUserReader } from '../../ports/admin-user-reader.port';
import { ListAdminUserWorkspacesHandler } from './list-admin-user-workspaces.handler';
import { ListAdminUserWorkspacesQuery } from './list-admin-user-workspaces.query';

function createHandler(user: unknown, total: number) {
  const findUserById = jest.fn().mockResolvedValue(user);
  const listUserWorkspaces = jest.fn().mockResolvedValue({
    items: [],
    total,
    page: 1,
    limit: 20,
  });
  const reader = {
    findUserById,
    listUserWorkspaces,
  } as unknown as AdminUserReader;

  return {
    handler: new ListAdminUserWorkspacesHandler(reader),
    listUserWorkspaces,
  };
}

describe('ListAdminUserWorkspacesHandler', () => {
  it('passes the user and paging to the reader and computes total pages', async () => {
    const { handler, listUserWorkspaces } = createHandler({ id: 'user-1' }, 41);

    const result = await handler.execute(
      new ListAdminUserWorkspacesQuery('user-1', 1, 20),
    );

    expect(listUserWorkspaces).toHaveBeenCalledWith({
      userId: 'user-1',
      page: 1,
      limit: 20,
    });
    expect(result.total).toBe(41);
    expect(result.totalPages).toBe(3);
  });

  it('returns an empty list when the user is in no workspace', async () => {
    const { handler } = createHandler({ id: 'user-1' }, 0);

    const result = await handler.execute(
      new ListAdminUserWorkspacesQuery('user-1'),
    );

    expect(result.items).toEqual([]);
    expect(result.totalPages).toBe(0);
  });

  it('throws NotFound and skips the list when the user does not exist', async () => {
    const { handler, listUserWorkspaces } = createHandler(null, 0);

    await expect(
      handler.execute(new ListAdminUserWorkspacesQuery('missing')),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(listUserWorkspaces).not.toHaveBeenCalled();
  });
});
