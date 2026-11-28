import type {
  AdminNotificationOverviewData,
  AdminNotificationReader,
} from '../../ports/admin-notification-reader.port';
import { GetAdminNotificationOverviewHandler } from './get-admin-notification-overview.handler';
import { GetAdminNotificationOverviewQuery } from './get-admin-notification-overview.query';

function overview(
  partial: Partial<AdminNotificationOverviewData> = {},
): AdminNotificationOverviewData {
  return {
    totals: { total: 0, read: 0, archived: 0, receivers: 0 },
    byDay: [],
    byType: [],
    bySender: [],
    topWorkspaces: [],
    slackByStatus: [],
    slackRecentFailures: [],
    ...partial,
  };
}

function createHandler(data: AdminNotificationOverviewData) {
  const getOverview = jest.fn().mockResolvedValue(data);
  const reader = { getOverview } as unknown as AdminNotificationReader;

  return {
    handler: new GetAdminNotificationOverviewHandler(reader),
    getOverview,
  };
}

describe('GetAdminNotificationOverviewHandler', () => {
  afterEach(() => jest.useRealTimers());

  it('starts the period at UTC midnight days - 1 ago', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T09:30:00.000Z'));
    const { handler, getOverview } = createHandler(overview());

    const result = await handler.execute(
      new GetAdminNotificationOverviewQuery(7),
    );

    expect(getOverview).toHaveBeenCalledWith(
      new Date('2026-11-22T00:00:00.000Z'),
    );
    expect(result.days).toBe(7);
    expect(result.since).toEqual(new Date('2026-11-22T00:00:00.000Z'));
  });

  it('computes unread, read rate and Slack totals', async () => {
    const { handler } = createHandler(
      overview({
        totals: { total: 40, read: 30, archived: 2, receivers: 6 },
        slackByStatus: [
          { status: 'SENT', count: 5 },
          { status: 'FAILED', count: 2 },
        ],
      }),
    );

    const result = await handler.execute(
      new GetAdminNotificationOverviewQuery(30),
    );

    expect(result.notifications).toEqual({
      total: 40,
      read: 30,
      unread: 10,
      archived: 2,
      readRate: 0.75,
      receivers: 6,
    });
    expect(result.slack.total).toBe(7);
    expect(result.slack.failed).toBe(2);
    expect(result.email).toEqual({ tracked: false });
  });

  it('returns a null read rate and no Slack failures when nothing was sent', async () => {
    const { handler } = createHandler(overview());

    const result = await handler.execute(
      new GetAdminNotificationOverviewQuery(90),
    );

    expect(result.notifications.readRate).toBeNull();
    expect(result.notifications.unread).toBe(0);
    expect(result.slack).toEqual({
      total: 0,
      failed: 0,
      byStatus: [],
      recentFailures: [],
    });
  });
});
