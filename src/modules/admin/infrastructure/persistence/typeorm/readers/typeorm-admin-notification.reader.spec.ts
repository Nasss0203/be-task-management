import type { DataSource } from 'typeorm';

import { TypeOrmAdminNotificationReader } from './typeorm-admin-notification.reader';

function createReader(...results: unknown[]) {
  const query = jest.fn<Promise<unknown>, [string, unknown[]]>();
  results.forEach((result) => query.mockResolvedValueOnce(result));
  const dataSource = { query } as unknown as DataSource;

  return { reader: new TypeOrmAdminNotificationReader(dataSource), query };
}

const since = new Date('2026-11-01T00:00:00.000Z');

describe('TypeOrmAdminNotificationReader.getOverview', () => {
  it('runs every query in turn with the period start and maps the rows', async () => {
    const { reader, query } = createReader(
      [{ total: '3', read: '2', archived: '0', receivers: '2' }],
      [{ date: '2026-11-01', total: '3', read: '2' }],
      [{ type: 'comment.mentioned', total: '3', read: '2' }],
      [{ senderType: 'USER', total: '3' }],
      [{ workspaceId: null, name: null, total: '3' }],
      [{ status: 'FAILED', count: '1' }],
      [
        {
          notificationType: 'page.mentioned',
          error: 'channel_not_found',
          attempts: '3',
          createdAt: '2026-11-02T08:00:00.000Z',
        },
      ],
    );

    const result = await reader.getOverview(since);

    expect(query).toHaveBeenCalledTimes(7);
    query.mock.calls.forEach(([, parameters]) =>
      expect(parameters).toEqual([since]),
    );
    expect(result).toEqual({
      totals: { total: 3, read: 2, archived: 0, receivers: 2 },
      byDay: [{ date: '2026-11-01', total: 3, read: 2 }],
      byType: [{ type: 'comment.mentioned', total: 3, read: 2 }],
      bySender: [{ senderType: 'USER', total: 3 }],
      topWorkspaces: [{ workspaceId: null, name: null, total: 3 }],
      slackByStatus: [{ status: 'FAILED', count: 1 }],
      slackRecentFailures: [
        {
          notificationType: 'page.mentioned',
          error: 'channel_not_found',
          attempts: 3,
          createdAt: new Date('2026-11-02T08:00:00.000Z'),
        },
      ],
    });
  });

  it('compares local notification timestamps with the UTC period start', async () => {
    const { reader, query } = createReader([], [], [], [], [], [], []);

    await reader.getOverview(since);

    const notificationSql = query.mock.calls
      .map(([sql]) => sql)
      .filter((sql) => sql.includes('FROM notifications'));
    expect(notificationSql).toHaveLength(4);
    notificationSql.forEach((sql) =>
      expect(sql).toContain(
        "($1::timestamptz AT TIME ZONE current_setting('TimeZone'))",
      ),
    );
    expect(query.mock.calls[1][0]).toContain(
      "((day AT TIME ZONE 'UTC') AT TIME ZONE current_setting('TimeZone'))",
    );
  });

  it('never reads notification content or Slack titles', async () => {
    const { reader, query } = createReader([], [], [], [], [], [], []);

    await reader.getOverview(since);

    query.mock.calls.forEach(([sql]) => {
      expect(sql).not.toMatch(/\b(title|message|metadata|action_url)\b/);
    });
    expect(query.mock.calls[6][0]).toContain('left(error, 200)');
  });

  it('returns zero totals when the count row is missing', async () => {
    const { reader } = createReader([], [], [], [], [], [], []);

    const result = await reader.getOverview(since);

    expect(result.totals).toEqual({
      total: 0,
      read: 0,
      archived: 0,
      receivers: 0,
    });
  });
});
