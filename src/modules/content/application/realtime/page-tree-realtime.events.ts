import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';

export const PAGE_TREE_CHANGED: RealtimeEvent = {
  type: 'page.tree-changed',
  payload: {},
};
