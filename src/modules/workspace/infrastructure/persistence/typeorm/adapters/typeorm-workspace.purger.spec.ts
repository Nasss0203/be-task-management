import { TypeOrmWorkspacePurger } from './typeorm-workspace.purger';

describe('TypeOrmWorkspacePurger', () => {
  const purger = new TypeOrmWorkspacePurger();

  it('deletes published sites before the workspace and returns S3 keys only', async () => {
    const statements: string[] = [];
    const query = jest.fn((sql: string) => {
      statements.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
      if (sql.includes('FROM workspace_members')) {
        return Promise.resolve([{ user_id: 'owner-1' }]);
      }
      if (sql.includes('DELETE FROM attachments')) {
        return Promise.resolve([
          [{ storage_key: 'attachments/a.pdf' }, { storage_key: null }],
          2,
        ]);
      }
      if (sql.includes('FROM workspace_exports')) {
        return Promise.resolve([{ file_key: 'exports/ws-1/e1.zip' }]);
      }
      return Promise.resolve([]);
    });

    const result = await purger.purge('ws-1', { query } as never);

    expect(result).toEqual({
      memberIds: ['owner-1'],
      storageKeys: ['attachments/a.pdf', 'exports/ws-1/e1.zip'],
    });
    expect(statements.slice(-2)).toEqual([
      'DELETE FROM published_sites',
      'DELETE FROM workspaces',
    ]);
    expect(statements).not.toContain('DELETE FROM workspace_subscriptions');
    expect(statements).not.toContain('DELETE FROM payment_orders');
  });

  it('reports an active paid plan before marketplace templates', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);

    await expect(purger.findBlocker('ws-1', { query } as never)).resolves.toBe(
      'PAID_PLAN_ACTIVE',
    );
  });

  it('reports a marketplace template when there is no paid plan', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ '?column?': 1 }]);

    await expect(purger.findBlocker('ws-1', { query } as never)).resolves.toBe(
      'MARKETPLACE_TEMPLATE',
    );
  });
});
