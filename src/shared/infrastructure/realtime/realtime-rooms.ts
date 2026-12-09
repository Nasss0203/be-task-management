export const REALTIME_NAMESPACE = '/realtime';
export const REALTIME_EVENT = 'event';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const JOINABLE_ROOM = new RegExp(
  `^(workspace|page|presence|public-page):(${UUID})$`,
  'i',
);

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
