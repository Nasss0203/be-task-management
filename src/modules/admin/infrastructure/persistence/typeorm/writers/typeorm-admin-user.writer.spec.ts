import type { DataSource, EntityManager } from 'typeorm';

import { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';

import { TypeOrmAdminUserWriter } from './typeorm-admin-user.writer';

const actor = { userId: 'admin-1', ipAddress: '::1', userAgent: 'Chrome' };

function createWriter(...results: unknown[]) {
  const query = jest.fn();
  results.forEach((result) =>
    result instanceof Error
      ? query.mockRejectedValueOnce(result)
      : query.mockResolvedValueOnce(result),
  );
  const manager = { query } as unknown as EntityManager;
  const dataSource = {
    transaction: jest.fn(
      (callback: (manager: EntityManager) => Promise<unknown>) =>
        callback(manager),
    ),
  } as unknown as DataSource;

  const notify = jest.fn();

  return {
    writer: new TypeOrmAdminUserWriter(dataSource, { notify }),
    query,
    notify,
  };
}

function insertedChanges(query: jest.Mock): unknown {
  const insert = query.mock.calls.find(([sql]: [string]) =>
    sql.includes('INSERT INTO admin_actions'),
  ) as [string, unknown[]] | undefined;

  return insert ? JSON.parse(insert[1][4] as string) : undefined;
}

describe('TypeOrmAdminUserWriter', () => {
  it('records the previous and new role in the same transaction', async () => {
    const { writer, query, notify } = createWriter(
      [{ isActive: true, systemRole: SystemRole.USER }],
      [
        [
          {
            id: 'user-1',
            systemRole: SystemRole.SYSTEM_ADMIN,
            updatedAt: '2026-11-18T08:00:00.000Z',
          },
        ],
        1,
      ],
      [],
    );

    const result = await writer.updateUserRole({
      userId: 'user-1',
      systemRole: SystemRole.SYSTEM_ADMIN,
      actor,
    });

    expect(result?.systemRole).toBe(SystemRole.SYSTEM_ADMIN);
    expect(notify.mock.calls).toEqual([['users'], ['security']]);
    expect(insertedChanges(query)).toEqual({
      systemRole: { from: SystemRole.USER, to: SystemRole.SYSTEM_ADMIN },
    });
    const [, insertParameters] = query.mock.calls[2] as [string, unknown[]];
    expect(insertParameters.slice(0, 4)).toEqual([
      'admin-1',
      'USER_ROLE_CHANGED',
      'USER',
      'user-1',
    ]);
  });

  it('records a status change', async () => {
    const { writer, query } = createWriter(
      [{ isActive: true, systemRole: SystemRole.USER }],
      [
        [
          {
            id: 'user-1',
            isActive: false,
            updatedAt: '2026-11-18T08:00:00.000Z',
          },
        ],
        1,
      ],
      [],
    );

    await writer.updateUserStatus({ userId: 'user-1', isActive: false, actor });

    expect(insertedChanges(query)).toEqual({
      isActive: { from: true, to: false },
    });
  });

  it('fails the change when the audit row cannot be written', async () => {
    const { writer } = createWriter(
      [{ isActive: true, systemRole: SystemRole.USER }],
      [
        [
          {
            id: 'user-1',
            systemRole: SystemRole.SYSTEM_ADMIN,
            updatedAt: '2026-11-18T08:00:00.000Z',
          },
        ],
        1,
      ],
      new Error('insert failed'),
    );

    await expect(
      writer.updateUserRole({
        userId: 'user-1',
        systemRole: SystemRole.SYSTEM_ADMIN,
        actor,
      }),
    ).rejects.toThrow('insert failed');
  });

  it('returns null without recording when the user does not exist', async () => {
    const { writer, query } = createWriter([]);

    await expect(
      writer.updateUserStatus({ userId: 'missing', isActive: false, actor }),
    ).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
  });

  describe('inviteAdmin', () => {
    const input = {
      contactEmail: 'nam@gmail.com',
      accountName: 'nam',
      accountDomain: 'admin.example.test',
      isAccountNameGenerated: true,
      systemRole: SystemRole.SYSTEM_ADMIN,
      activationTokenHash: 'hash',
      activationExpiresAt: new Date('2026-12-23T00:00:00Z'),
      actor,
    };
    const created = {
      id: 'user-9',
      email: 'nam@admin.example.test',
      contactEmail: 'nam@gmail.com',
      username: 'nam-2',
      systemRole: SystemRole.SYSTEM_ADMIN,
    };
    const uniqueViolation = () =>
      Object.assign(new Error('duplicate key'), { code: '23505' });
    const insertedUser = (query: jest.Mock): unknown[] => {
      const calls = query.mock.calls as [string, unknown[]][];
      return calls
        .filter(([sql]) => sql.includes('INSERT INTO users'))
        .at(-1)![1];
    };

    it('creates a separate account and records both addresses', async () => {
      const { writer, query } = createWriter(
        [],
        [{ username: 'nam' }],
        [created],
        [],
        [],
      );

      await expect(writer.inviteAdmin(input)).resolves.toMatchObject({
        status: 'INVITED',
        user: created,
      });
      expect(insertedUser(query).slice(0, 3)).toEqual([
        'nam@admin.example.test',
        'nam@gmail.com',
        'nam-2',
      ]);
      expect(insertedChanges(query)).toEqual({
        email: created.email,
        contactEmail: created.contactEmail,
        systemRole: created.systemRole,
      });
    });

    it('adds a suffix when a generated name is taken', async () => {
      const { writer, query } = createWriter(
        [{ name: 'nam' }, { name: 'nam-2' }],
        [],
        [created],
        [],
        [],
      );

      await writer.inviteAdmin(input);

      expect(insertedUser(query)[0]).toBe('nam-3@admin.example.test');
    });

    it('refuses a typed name that is taken', async () => {
      const { writer, query, notify } = createWriter([{ name: 'nam' }]);

      await expect(
        writer.inviteAdmin({ ...input, isAccountNameGenerated: false }),
      ).resolves.toEqual({ status: 'EMAIL_TAKEN' });
      expect(query).toHaveBeenCalledTimes(1);
      expect(notify).not.toHaveBeenCalled();
    });

    it('retries with the next name after losing a race', async () => {
      const { writer, query } = createWriter(
        [],
        [],
        uniqueViolation(),
        [{ name: 'nam' }],
        [{ username: 'nam' }],
        [created],
        [],
        [],
      );

      await writer.inviteAdmin(input);

      expect(insertedUser(query)[0]).toBe('nam-2@admin.example.test');
    });

    it('reports a typed name as taken after losing a race', async () => {
      const { writer } = createWriter([], [], uniqueViolation(), [
        { name: 'nam' },
      ]);

      await expect(
        writer.inviteAdmin({ ...input, isAccountNameGenerated: false }),
      ).resolves.toEqual({ status: 'EMAIL_TAKEN' });
    });
  });
});
