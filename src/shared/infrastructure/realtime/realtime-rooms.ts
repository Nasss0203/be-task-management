export const REALTIME_NAMESPACE = '/realtime';
export const REALTIME_EVENT = 'event';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const JOINABLE_ROOM = new RegExp(
  `^(workspace|page|presence|public-page):(${UUID})$`,
  'i',
);

const UUID_ONLY = new RegExp(`^${UUID}$`, 'i');
export const MAX_DRAFT_TEXT_LENGTH = 10_000;

export type BlockDraft = {
  pageId: string;
  blockId: string;
  rowId: string | null;
  text: string;
};

const asUuid = (value: unknown): string | null =>
  typeof value === 'string' && UUID_ONLY.test(value)
    ? value.toLowerCase()
    : null;

export function parseBlockDraft(body: unknown): BlockDraft | null {
  if (!body || typeof body !== 'object') return null;

  const { pageId, blockId, rowId, text } = body as Record<string, unknown>;
  const page = asUuid(pageId);
  const block = asUuid(blockId);
  const row = rowId === undefined || rowId === null ? null : asUuid(rowId);

  if (
    !page ||
    !block ||
    (rowId != null && !row) ||
    typeof text !== 'string' ||
    text.length > MAX_DRAFT_TEXT_LENGTH
  ) {
    return null;
  }

  return { pageId: page, blockId: block, rowId: row, text };
}

export type JoinableRoom = {
  type: 'workspace' | 'page' | 'presence' | 'public-page';
  id: string;
};

export function parseJoinableRoom(room: unknown): JoinableRoom | null {
  if (typeof room !== 'string') {
    return null;
  }

  const match = JOINABLE_ROOM.exec(room);

  if (!match) {
    return null;
  }

  return {
    type: match[1].toLowerCase() as JoinableRoom['type'],
    id: match[2].toLowerCase(),
  };
}
