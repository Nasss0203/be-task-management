import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';

export const WORKSPACE_BILLING_CHANGED = 'workspace.billing-changed';

export const workspaceBillingChanged = (
  workspaceId: string,
): RealtimeEvent => ({
  type: WORKSPACE_BILLING_CHANGED,
  payload: { workspaceId },
});
