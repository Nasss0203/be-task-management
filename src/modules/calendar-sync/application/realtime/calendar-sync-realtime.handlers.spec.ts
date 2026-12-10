import { DeleteGoogleCalendarSyncCommand } from '../commands/delete-google-calendar-sync/delete-google-calendar-sync.command';
import { DeleteGoogleCalendarSyncHandler } from '../commands/delete-google-calendar-sync/delete-google-calendar-sync.handler';

describe('DeleteGoogleCalendarSyncHandler realtime', () => {
  const realtime = { publish: jest.fn(), evict: jest.fn() };
  const sync = { id: 'sync-1', googleCalendarId: 'calendar-1' };
  const syncs = {
    findByConnectionAndDatabase: jest.fn(),
    delete: jest.fn(),
  };
  const handler = new DeleteGoogleCalendarSyncHandler(
    {
      findByUserId: jest
        .fn()
        .mockResolvedValue({ id: 'connection-1', userId: 'user-1' }),
    } as never,
    syncs as never,
    { deleteCalendar: jest.fn() } as never,
    { issue: jest.fn().mockResolvedValue(null) } as never,
    realtime as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('tells the user after the sync is removed', async () => {
    syncs.findByConnectionAndDatabase.mockResolvedValue(sync);

    await handler.execute(
      new DeleteGoogleCalendarSyncCommand('database-1', 'user-1'),
    );

    expect(syncs.delete).toHaveBeenCalledWith('sync-1');
    expect(realtime.publish).toHaveBeenCalledWith('user:user-1', {
      type: 'calendar-sync.changed',
      payload: { databaseId: 'database-1' },
    });
  });

  it('publishes nothing when there is no sync', async () => {
    syncs.findByConnectionAndDatabase.mockResolvedValue(null);

    await handler.execute(
      new DeleteGoogleCalendarSyncCommand('database-1', 'user-1'),
    );

    expect(realtime.publish).not.toHaveBeenCalled();
  });
});
