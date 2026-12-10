import {
  ADMIN_CHANGED,
  ADMIN_ROOM,
} from 'src/shared/application/ports/realtime-publisher.port';

import {
  ADMIN_CHANGE_FLUSH_MS,
  AdminChangeBroadcaster,
} from './admin-change.broadcaster';
import type { RealtimeGateway } from './realtime.gateway';

describe('AdminChangeBroadcaster', () => {
  let emitToRoom: jest.Mock;
  let broadcaster: AdminChangeBroadcaster;

  beforeEach(() => {
    jest.useFakeTimers();
    emitToRoom = jest.fn();
    broadcaster = new AdminChangeBroadcaster({
      emitToRoom,
    } as unknown as RealtimeGateway);
  });

  afterEach(() => {
    broadcaster.onModuleDestroy();
    jest.useRealTimers();
  });

  it('flushes after 2 seconds', () => {
    expect(ADMIN_CHANGE_FLUSH_MS).toBe(2_000);
  });

  it('emits each kind once per window to the admin room', () => {
    for (let i = 0; i < 5; i++) broadcaster.notify('users');
    broadcaster.notify('billing');

    jest.advanceTimersByTime(ADMIN_CHANGE_FLUSH_MS - 1);
    expect(emitToRoom).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(emitToRoom).toHaveBeenCalledTimes(2);
    expect(emitToRoom).toHaveBeenCalledWith(ADMIN_ROOM, {
      type: ADMIN_CHANGED,
      payload: { kind: 'users' },
    });
    expect(emitToRoom).toHaveBeenCalledWith(ADMIN_ROOM, {
      type: ADMIN_CHANGED,
      payload: { kind: 'billing' },
    });
  });

  it('does not extend the window when more changes arrive', () => {
    broadcaster.notify('workspaces');
    jest.advanceTimersByTime(ADMIN_CHANGE_FLUSH_MS - 500);
    broadcaster.notify('workspaces');
    jest.advanceTimersByTime(500);

    expect(emitToRoom).toHaveBeenCalledTimes(1);
  });

  it('starts a new window after a flush', () => {
    broadcaster.notify('users');
    jest.advanceTimersByTime(ADMIN_CHANGE_FLUSH_MS);
    broadcaster.notify('users');

    expect(emitToRoom).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(ADMIN_CHANGE_FLUSH_MS);
    expect(emitToRoom).toHaveBeenCalledTimes(2);
  });

  it('keeps emitting the other kinds when one emit throws', () => {
    emitToRoom.mockImplementationOnce(() => {
      throw new Error('socket down');
    });
    broadcaster.notify('users');
    broadcaster.notify('billing');

    expect(() => jest.advanceTimersByTime(ADMIN_CHANGE_FLUSH_MS)).not.toThrow();
    expect(emitToRoom).toHaveBeenCalledTimes(2);
  });

  it('drops pending changes on module destroy', () => {
    broadcaster.notify('users');
    broadcaster.onModuleDestroy();
    jest.advanceTimersByTime(ADMIN_CHANGE_FLUSH_MS);

    expect(emitToRoom).not.toHaveBeenCalled();
  });
});
