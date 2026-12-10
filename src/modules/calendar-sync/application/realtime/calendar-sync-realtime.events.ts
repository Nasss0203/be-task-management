import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';

export const CALENDAR_SYNC_CHANGED = 'calendar-sync.changed';

export const calendarSyncChanged = (
  databaseId: string | null,
): RealtimeEvent => ({
  type: CALENDAR_SYNC_CHANGED,
  payload: { databaseId },
});
