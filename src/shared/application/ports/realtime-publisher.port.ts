export const REALTIME_PUBLISHER = Symbol('REALTIME_PUBLISHER');

export type RealtimeEvent = {
  type: string;
  payload: Record<string, unknown>;
};

export const userRoom = (userId: string) => `user:${userId}`;
export const workspaceRoom = (workspaceId: string) =>
  `workspace:${workspaceId}`;
export const pageRoom = (pageId: string) => `page:${pageId}`;

export interface RealtimePublisher {
  publish(room: string, event: RealtimeEvent): void;
}
