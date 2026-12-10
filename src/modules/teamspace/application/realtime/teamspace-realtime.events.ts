import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';

export const TEAMSPACE_CHANGED = 'teamspace.changed';

export const teamspaceChanged = (teamspaceId: string): RealtimeEvent => ({
  type: TEAMSPACE_CHANGED,
  payload: { teamspaceId },
});
