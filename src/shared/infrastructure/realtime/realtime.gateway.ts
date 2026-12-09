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
import { IDENTITY_TYPES } from 'src/modules/identity/identity.types';
import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';
import {
  type RealtimeEvent,
  userRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { IAuth } from 'src/types/auth';
import { PublicPageRealtimeAccess } from './public-page-realtime-access';

import {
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
        | 'REALTIME_FORBIDDEN';
    };

type RealtimeSocketData = { userId?: string; username?: string };

const socketData = (socket: Socket) => socket.data as RealtimeSocketData;

const MAX_GUEST_ROOMS = 5;
const PUBLIC_PAGE_PREFIX = 'public-page:';

const ROOM_ACCESS = {
  workspace: { permission: PERMISSIONS.WORKSPACE_READ, target: 'workspace' },
  page: { permission: PERMISSIONS.PAGE_READ, target: 'page' },
  presence: { permission: PERMISSIONS.PAGE_READ, target: 'page' },
} as const;

@WebSocketGateway({ namespace: REALTIME_NAMESPACE, transports: ['websocket'] })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly publicJoins = new WeakMap<
    Socket,
    Map<string, Promise<RealtimeAck>>
  >();
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private readonly server: Namespace;

  constructor(
    private readonly jwtService: JwtService,
    @Inject(IDENTITY_TYPES.services.FindUserService)
    private readonly findUserService: FindUserService,
    private readonly authorizationService: AuthorizationService,
    private readonly publicAccess: PublicPageRealtimeAccess,
  ) {}

  afterInit(server: Namespace): void {
    server.use((socket, next) => {
      this.authenticate(socket)
        .then((viewer) => {
          if (!viewer) {
            next(new Error('REALTIME_UNAUTHENTICATED'));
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

  emitToRoom(room: string, event: RealtimeEvent, exceptSocketId?: string) {
    const target = exceptSocketId
      ? this.server.to(room).except(exceptSocketId)
      : this.server.to(room);

    target.emit(REALTIME_EVENT, { room, ...event });
  }

  async emitToPublicPage(
    pageId: string,
    event: RealtimeEvent,
    exceptSocketId?: string,
  ): Promise<void> {
    const room = PUBLIC_PAGE_PREFIX + pageId;
    if (
      this.server.adapter.rooms.has(room) &&
      (await this.publicAccess.isPublic(pageId))
    ) {
      this.emitToRoom(room, event, exceptSocketId);
    }
  }

  private async joinPublicPage(
    socket: Socket,
    pageId: string,
    guest: boolean,
  ): Promise<RealtimeAck> {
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

  private async publishViewers(
    room: string,
    departingSocketId?: string,
  ): Promise<void> {
    try {
      const sockets = await this.server.in(room).fetchSockets();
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

      return user?.isActive ? { userId, username: user.username } : null;
    } catch (error) {
      this.logger.debug(
        `Realtime handshake rejected: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }
}
