import { Inject, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import type { FindUserService } from 'src/modules/identity/application/ports/find-user.service.interface';
import {
  IDENTITY_TYPES,
  SystemRole,
} from 'src/modules/identity/identity.types';
import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';
import {
  PUBLIC_PAGE_ACCESS,
  type PublicPageAccess,
} from 'src/shared/application/ports/public-page-access.port';
import {
  ADMIN_ROOM,
  type RealtimeEvent,
  userRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { IAuth } from 'src/types/auth';

import {
  parseBlockDraft,
  parseJoinableRoom,
  REALTIME_EVENT,
  REALTIME_NAMESPACE,
} from './realtime-rooms';

export type RealtimeAck =
  | { ok: true }
  | {
      ok: false;
      code:
        | 'REALTIME_UNAUTHENTICATED'
        | 'REALTIME_INVALID_ROOM'
        | 'REALTIME_FORBIDDEN'
        | 'REALTIME_RATE_LIMITED'
        | 'REALTIME_INVALID_DRAFT';
    };

type RateWindow = { windowStartedAt: number; count: number };

type RealtimeSocketData = {
  userId?: string;
  username?: string;
  isAdmin?: boolean;
  guestJoins?: RateWindow;
  drafts?: RateWindow;
  draftAccess?: Map<string, { allowed: boolean; checkedAt: number }>;
};

const socketData = (socket: Socket) => socket.data as RealtimeSocketData;

const MAX_GUEST_ROOMS = 5;
export const MAX_GUEST_CONNECTIONS_PER_IP = 20;
export const MAX_GUEST_JOINS_PER_MINUTE = 30;
const GUEST_JOIN_WINDOW_MS = 60_000;
export const MAX_DRAFTS_PER_SECOND = 20;
const DRAFT_WINDOW_MS = 1_000;
export const DRAFT_ACCESS_TTL_MS = 30_000;
export const PAGE_BLOCK_DRAFT = 'page.block-draft';
const PUBLIC_PAGE_PREFIX = 'public-page:';

const clientIp = (socket: Socket): string => {
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  const header = Array.isArray(forwarded) ? forwarded.at(-1) : forwarded;
  const addresses = header?.split(',') ?? [];
  const client = (addresses.at(-2) ?? addresses.at(-1))?.trim();
  return client || socket.handshake.address;
};

const consumeWindow = (
  window: RateWindow | undefined,
  windowMs: number,
): RateWindow => {
  const now = Date.now();
  const current =
    window && now - window.windowStartedAt < windowMs
      ? window
      : { windowStartedAt: now, count: 0 };
  current.count += 1;
  return current;
};

const ROOM_ACCESS = {
  workspace: { permission: PERMISSIONS.WORKSPACE_READ, target: 'workspace' },
  page: { permission: PERMISSIONS.PAGE_READ, target: 'page' },
  presence: { permission: PERMISSIONS.PAGE_READ, target: 'page' },
} as const;

const guardedRoom = (room: string) => {
  const parsed = parseJoinableRoom(room);
  return parsed && parsed.type !== 'public-page'
    ? { type: parsed.type, id: parsed.id }
    : null;
};

@WebSocketGateway({ namespace: REALTIME_NAMESPACE, transports: ['websocket'] })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly publicJoins = new WeakMap<
    Socket,
    Map<string, Promise<RealtimeAck>>
  >();
  private readonly guestConnections = new Map<string, number>();
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private readonly server: Namespace;

  constructor(
    private readonly jwtService: JwtService,
    @Inject(IDENTITY_TYPES.services.FindUserService)
    private readonly findUserService: FindUserService,
    private readonly authorizationService: AuthorizationService,
    @Inject(PUBLIC_PAGE_ACCESS)
    private readonly publicAccess: PublicPageAccess,
  ) {}

  afterInit(server: Namespace): void {
    server.use((socket, next) => {
      this.authenticate(socket)
        .then((viewer) => {
          if (!viewer) {
            next(new Error('REALTIME_UNAUTHENTICATED'));
            return;
          }

          if (!viewer.userId && this.guestLimitReached(clientIp(socket))) {
            next(new Error('REALTIME_TOO_MANY_CONNECTIONS'));
            return;
          }

          Object.assign(socketData(socket), viewer);
          next();
        })
        .catch(() => next(new Error('REALTIME_UNAUTHENTICATED')));
    });
  }

  async handleConnection(socket: Socket): Promise<void> {
    const userId = socketData(socket).userId;

    if (!userId) {
      this.admitGuest(socket);
      return;
    }

    socket.on('disconnecting', () => {
      for (const room of socket.rooms) {
        if (room.startsWith('presence:')) {
          void this.publishViewers(room, socket.id);
        }
      }
    });

    await socket.join(userRoom(userId));
    if (socketData(socket).isAdmin) await socket.join(ADMIN_ROOM);
  }

  @SubscribeMessage('join')
  async join(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<RealtimeAck> {
    const userId = socketData(socket).userId;

    const room = parseJoinableRoom(
      (body as { room?: unknown } | null | undefined)?.room,
    );

    if (!room) {
      return { ok: false, code: 'REALTIME_INVALID_ROOM' };
    }

    if (room.type === 'public-page') {
      return this.joinPublicPage(socket, room.id, !userId);
    }

    if (!userId) return { ok: false, code: 'REALTIME_UNAUTHENTICATED' };

    const access = ROOM_ACCESS[room.type];
    const allowed = await this.authorizationService.authorize({
      userId,
      permissions: [access.permission],
      target: { type: access.target, id: room.id },
    });

    if (!allowed) {
      return { ok: false, code: 'REALTIME_FORBIDDEN' };
    }

    const name = room.type + ':' + room.id;
    await socket.join(name);
    if (room.type === 'presence') await this.publishViewers(name);

    return { ok: true };
  }

  @SubscribeMessage('leave')
  async leave(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<RealtimeAck> {
    const room = parseJoinableRoom(
      (body as { room?: unknown } | null | undefined)?.room,
    );

    if (!room) {
      return { ok: false, code: 'REALTIME_INVALID_ROOM' };
    }

    const name = room.type + ':' + room.id;
    this.publicJoins.get(socket)?.delete(name);
    if (!socket.rooms.has(name)) return { ok: true };

    await socket.leave(name);
    if (room.type === 'presence') await this.publishViewers(name);

    return { ok: true };
  }

  @SubscribeMessage('block.draft')
  async draft(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<RealtimeAck> {
    const { userId, username } = socketData(socket);
    if (!userId) return { ok: false, code: 'REALTIME_UNAUTHENTICATED' };

    const draft = parseBlockDraft(body);
    if (!draft) return { ok: false, code: 'REALTIME_INVALID_DRAFT' };

    const room = 'page:' + draft.pageId;
    if (!socket.rooms.has(room)) {
      return { ok: false, code: 'REALTIME_FORBIDDEN' };
    }

    if (!this.consumeDraft(socket)) {
      return { ok: false, code: 'REALTIME_RATE_LIMITED' };
    }

    if (!(await this.canEditPage(socket, userId, draft.pageId))) {
      return { ok: false, code: 'REALTIME_FORBIDDEN' };
    }

    this.emitToRoom(
      room,
      {
        type: PAGE_BLOCK_DRAFT,
        payload: {
          blockId: draft.blockId,
          rowId: draft.rowId,
          text: draft.text,
          user: { id: userId, username },
        },
      },
      socket.id,
    );

    return { ok: true };
  }

  emitToRoom(room: string, event: RealtimeEvent, exceptSocketId?: string) {
    const target = exceptSocketId
      ? this.server.to(room).except(exceptSocketId)
      : this.server.to(room);

    target.emit(REALTIME_EVENT, { room, ...event });
  }

  async removeUserFromRoom(userId: string, room: string): Promise<void> {
    if (await this.canStayInRoom(userId, room)) return;

    this.server.local.in(userRoom(userId)).socketsLeave(room);
    this.server.in(userRoom(userId)).socketsLeave(room);
    if (room.startsWith('presence:')) await this.publishViewers(room);
  }

  async revalidateUser(userId: string): Promise<void> {
    const sockets = await this.socketsIn(userRoom(userId));
    const rooms = new Set(sockets.flatMap((socket) => [...socket.rooms]));
    const lost = new Set<string>();

    for (const room of rooms) {
      if (!guardedRoom(room)) continue;
      if (!(await this.canStayInRoom(userId, room))) lost.add(room);
    }

    for (const socket of sockets) {
      for (const room of lost) socket.leave(room);
    }

    for (const room of lost) {
      if (room.startsWith('presence:')) await this.publishViewers(room);
    }
  }

  async revalidateRoom(room: string): Promise<void> {
    if (!guardedRoom(room)) return;

    const sockets = await this.socketsIn(room);
    const allowed = new Map<string, boolean>();

    for (const socket of sockets) {
      const { userId } = socket.data as RealtimeSocketData;
      if (!userId) continue;
      if (!allowed.has(userId)) {
        allowed.set(userId, await this.canStayInRoom(userId, room));
      }
      if (!allowed.get(userId)) socket.leave(room);
    }

    if (room.startsWith('presence:') && [...allowed.values()].includes(false)) {
      await this.publishViewers(room);
    }
  }

  private async socketsIn(room: string) {
    try {
      return await this.server.in(room).fetchSockets();
    } catch (error) {
      this.logger.warn(
        'Realtime is using only the sockets of this instance: ' +
          (error instanceof Error ? error.message : String(error)),
      );
      return this.server.local.in(room).fetchSockets();
    }
  }

  private async canStayInRoom(userId: string, room: string): Promise<boolean> {
    const parsed = guardedRoom(room);
    if (!parsed) return false;

    const access = ROOM_ACCESS[parsed.type];
    return this.authorizationService.authorize({
      userId,
      permissions: [access.permission],
      target: { type: access.target, id: parsed.id },
    });
  }

  async emitToPublicPage(
    pageId: string,
    event: RealtimeEvent,
    exceptSocketId?: string,
  ): Promise<void> {
    if (await this.publicAccess.isPublic(pageId)) {
      this.emitToRoom(PUBLIC_PAGE_PREFIX + pageId, event, exceptSocketId);
    }
  }

  private async joinPublicPage(
    socket: Socket,
    pageId: string,
    guest: boolean,
  ): Promise<RealtimeAck> {
    if (guest && !this.consumeGuestJoin(socket)) {
      return { ok: false, code: 'REALTIME_RATE_LIMITED' };
    }

    const room = PUBLIC_PAGE_PREFIX + pageId;
    let pending = this.publicJoins.get(socket);
    if (!pending) {
      pending = new Map();
      this.publicJoins.set(socket, pending);
    }

    const existing = pending.get(room);
    if (existing) return existing;

    if (guest && !socket.rooms.has(room)) {
      const rooms = new Set([...socket.rooms, ...pending.keys()]);
      const count = [...rooms].filter((name) =>
        name.startsWith(PUBLIC_PAGE_PREFIX),
      ).length;
      if (count >= MAX_GUEST_ROOMS)
        return { ok: false, code: 'REALTIME_FORBIDDEN' };
    }

    const joins = pending;
    const result = this.publicAccess
      .isPublic(pageId)
      .then(async (allowed): Promise<RealtimeAck> => {
        if (!socket.connected || joins.get(room) !== result) {
          return { ok: false, code: 'REALTIME_FORBIDDEN' };
        }
        if (!allowed) {
          await socket.leave(room);
          return { ok: false, code: 'REALTIME_FORBIDDEN' };
        }
        await socket.join(room);
        return { ok: true };
      });
    joins.set(room, result);
    try {
      return await result;
    } finally {
      if (joins.get(room) === result) joins.delete(room);
    }
  }

  private guestLimitReached(ip: string): boolean {
    return (this.guestConnections.get(ip) ?? 0) >= MAX_GUEST_CONNECTIONS_PER_IP;
  }

  private admitGuest(socket: Socket): void {
    const ip = clientIp(socket);
    if (this.guestLimitReached(ip)) {
      socket.disconnect(true);
      return;
    }

    this.guestConnections.set(ip, (this.guestConnections.get(ip) ?? 0) + 1);
    socket.once('disconnect', () => {
      const remaining = (this.guestConnections.get(ip) ?? 1) - 1;
      if (remaining > 0) this.guestConnections.set(ip, remaining);
      else this.guestConnections.delete(ip);
    });
  }

  private consumeGuestJoin(socket: Socket): boolean {
    const data = socketData(socket);
    data.guestJoins = consumeWindow(data.guestJoins, GUEST_JOIN_WINDOW_MS);
    return data.guestJoins.count <= MAX_GUEST_JOINS_PER_MINUTE;
  }

  private consumeDraft(socket: Socket): boolean {
    const data = socketData(socket);
    data.drafts = consumeWindow(data.drafts, DRAFT_WINDOW_MS);
    return data.drafts.count <= MAX_DRAFTS_PER_SECOND;
  }

  private async canEditPage(
    socket: Socket,
    userId: string,
    pageId: string,
  ): Promise<boolean> {
    const data = socketData(socket);
    data.draftAccess ??= new Map();
    const cached = data.draftAccess.get(pageId);
    const now = Date.now();
    if (cached && now - cached.checkedAt < DRAFT_ACCESS_TTL_MS) {
      return cached.allowed;
    }

    const allowed = await this.authorizationService.authorize({
      userId,
      permissions: [PERMISSIONS.PAGE_BLOCK_UPDATE],
      target: { type: 'page', id: pageId },
    });
    data.draftAccess.set(pageId, { allowed, checkedAt: now });
    return allowed;
  }

  private async publishViewers(
    room: string,
    departingSocketId?: string,
  ): Promise<void> {
    try {
      const sockets = await this.socketsIn(room);
      const viewers = new Map<string, { id: string; username: string }>();
      for (const socket of sockets) {
        if (socket.id === departingSocketId) continue;
        const { userId, username } = socket.data as RealtimeSocketData;
        if (userId && username) {
          viewers.set(userId, { id: userId, username });
        }
      }

      this.emitToRoom(room, {
        type: 'page.viewers',
        payload: { viewers: [...viewers.values()] },
      });
    } catch (error) {
      this.logger.debug(
        'Realtime presence update failed: ' +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }

  private async authenticate(
    socket: Socket,
  ): Promise<RealtimeSocketData | null> {
    const token = (socket.handshake.auth as { token?: unknown } | undefined)
      ?.token;

    if (token === undefined) return {};

    if (typeof token !== 'string' || token.length === 0) {
      return null;
    }

    try {
      const payload = await this.jwtService.verifyAsync<IAuth>(token);
      const userId = payload.id ?? payload.sub;

      if (!userId) {
        return null;
      }

      const user = await this.findUserService.findUserById(userId);

      if (!user?.isActive) return null;
      const role = await this.findUserService.findSystemRoleById(userId);
      return {
        userId,
        username: user.username,
        isAdmin:
          role === SystemRole.SYSTEM_ADMIN || role === SystemRole.SUPER_ADMIN,
      };
    } catch (error) {
      this.logger.debug(
        `Realtime handshake rejected: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }
}
