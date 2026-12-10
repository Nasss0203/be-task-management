import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';

export const WORKSPACE_EXPORT_CHANGED = 'workspace-export.changed';

export const workspaceExportChanged = (record: {
  id: string;
  workspaceId: string;
}): RealtimeEvent => ({
  type: WORKSPACE_EXPORT_CHANGED,
  payload: { exportId: record.id, workspaceId: record.workspaceId },
});
