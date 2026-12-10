import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';

export const PAGE_ACCESS_CHANGED = 'page.access-changed';

export const pageAccessChanged = (pageId: string): RealtimeEvent => ({
  type: PAGE_ACCESS_CHANGED,
  payload: { pageId },
});
