import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';

export const PAGE_BLOCKS_CHANGED = 'page.blocks-changed';

export const pageBlocksChanged = (rowId: string | null): RealtimeEvent => ({
  type: PAGE_BLOCKS_CHANGED,
  payload: { rowId },
});
