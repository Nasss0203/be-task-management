import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';

export const WORKSPACE_CHANGED = 'workspace.changed';

export const workspaceChanged = (workspaceId: string): RealtimeEvent => ({
  type: WORKSPACE_CHANGED,
  payload: { workspaceId },
});
