import type { DataSource } from 'typeorm';

import { TypeOrmAdminUserReader } from './typeorm-admin-user.reader';

function createReader(...results: unknown[]) {
  const query = jest.fn<Promise<unknown>, [string, unknown[]]>();
  results.forEach((result) => query.mockResolvedValueOnce(result));
  const dataSource = { query } as unknown as DataSource;

  return { reader: new TypeOrmAdminUserReader(dataSource), query };
}

describe('TypeOrmAdminUserReader.listUserWorkspaces', () => {
  it('lists memberships of the user, active workspaces and owners first', async () => {
    const { reader, query } = createReader([], [{ total: '0' }]);

    await reader.listUserWorkspaces({ userId: 'user-1', page: 3, limit: 10 });

    const [listSql, listParameters] = query.mock.calls[0];
    expect(listSql).toContain('WHERE member.user_id = $1');
    expect(listSql).toMatch(
      /CASE WHEN w\.deleted_at IS NULL THEN 0 ELSE 1 END,\s+CASE WHEN member\.role_name = 'OWNER' THEN 0 ELSE 1 END,\s+member\.joined_at DESC/,
    );
    expect(listParameters).toEqual(['user-1', 10, 20]);
    expect(query.mock.calls[1][1]).toEqual(['user-1']);
  });

  it('maps guest rows, trashed workspaces and missing dates', async () => {
    const { reader } = createReader(
      [
        {
          workspaceId: 'workspace-1',
          name: 'Old team',
          icon: null,
          membershipType: 'GUEST',
          roleName: null,
          joinedAt: '2026-10-01T00:00:00.000Z',
          lastOpenedAt: null,
          workspaceDeletedAt: '2026-11-01T00:00:00.000Z',
        },
      ],
      [{ total: '1' }],
    );

    const result = await reader.listUserWorkspaces({
      userId: 'user-1',
      page: 1,
      limit: 20,
    });

    expect(result).toEqual({
      items: [
        {
          workspaceId: 'workspace-1',
          name: 'Old team',
          icon: null,
          membershipType: 'GUEST',
          roleName: null,
          joinedAt: new Date('2026-10-01T00:00:00.000Z'),
          lastOpenedAt: null,
          workspaceDeletedAt: new Date('2026-11-01T00:00:00.000Z'),
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
    });
  });

  it('clamps paging values', async () => {
    const { reader, query } = createReader([], [{ total: '0' }]);

    const result = await reader.listUserWorkspaces({
      userId: 'user-1',
      page: 0,
      limit: 500,
    });

    expect(query.mock.calls[0][1]).toEqual(['user-1', 100, 0]);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(100);
  });
});
