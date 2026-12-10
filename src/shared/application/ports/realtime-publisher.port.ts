export const REALTIME_PUBLISHER = Symbol('REALTIME_PUBLISHER');

export type RealtimeEvent = {
  type: string;
  payload: Record<string, unknown>;
};

export const ADMIN_ROOM = 'admin';
export const ADMIN_CHANGED = 'admin.changed';
export type AdminChangeKind =
  | 'users'
  | 'workspaces'
  | 'security'
  | 'activities'
  | 'billing'
  | 'limit-requests'
  | 'templates'
  | 'published-sites'
  | 'notifications'
  | 'jobs';

export const ADMIN_CHANGE_NOTIFIER = Symbol('ADMIN_CHANGE_NOTIFIER');

export interface AdminChangeNotifier {
  notify(kind: AdminChangeKind): void;
}

export const userRoom = (userId: string) => `user:${userId}`;
export const workspaceRoom = (workspaceId: string) =>
  `workspace:${workspaceId}`;
export const pageRoom = (pageId: string) => `page:${pageId}`;

export interface RealtimePublisher {
  publish(room: string, event: RealtimeEvent): void;
  evict(userId: string, room: string): void;
  revalidateUser(userId: string): void;
  revalidateRoom(room: string): void;
}
