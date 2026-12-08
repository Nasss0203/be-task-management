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

type RealtimeSocketData = { userId?: string };

const socketData = (socket: Socket) => socket.data as RealtimeSocketData;

const ROOM_PERMISSION = {
  workspace: PERMISSIONS.WORKSPACE_READ,
  page: PERMISSIONS.PAGE_READ,
} as const;

@WebSocketGateway({ namespace: REALTIME_NAMESPACE, transports: ['websocket'] })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  private readonly server: Namespace;

  constructor(
    private readonly jwtService: JwtService,
    @Inject(IDENTITY_TYPES.services.FindUserService)
    private readonly findUserService: FindUserService,
    private readonly authorizationService: AuthorizationService,
  ) {}

  afterInit(server: Namespace): void {
    server.use((socket, next) => {
      this.authenticate(socket)
        .then((userId) => {
          if (!userId) {
            next(new Error('REALTIME_UNAUTHENTICATED'));
            return;
          }

          socketData(socket).userId = userId;
          next();
        })
        .catch(() => next(new Error('REALTIME_UNAUTHENTICATED')));
    });
  }

  async handleConnection(socket: Socket): Promise<void> {
    const userId = socketData(socket).userId;

    if (!userId) {
      socket.disconnect(true);
      return;
    }

    await socket.join(userRoom(userId));
  }

  @SubscribeMessage('join')
  async join(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<RealtimeAck> {
    const userId = socketData(socket).userId;

    if (!userId) {
      return { ok: false, code: 'REALTIME_UNAUTHENTICATED' };
    }

    const room = parseJoinableRoom(
      (body as { room?: unknown } | null | undefined)?.room,
    );

    if (!room) {
      return { ok: false, code: 'REALTIME_INVALID_ROOM' };
    }

    const allowed = await this.authorizationService.authorize({
      userId,
      permissions: [ROOM_PERMISSION[room.type]],
      target: { type: room.type, id: room.id },
    });

    if (!allowed) {
      return { ok: false, code: 'REALTIME_FORBIDDEN' };
    }

    await socket.join(`${room.type}:${room.id}`);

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

    await socket.leave(`${room.type}:${room.id}`);

    return { ok: true };
  }

  emitToRoom(room: string, event: RealtimeEvent, exceptSocketId?: string) {
    const target = exceptSocketId
      ? this.server.to(room).except(exceptSocketId)
      : this.server.to(room);

    target.emit(REALTIME_EVENT, { room, ...event });
  }

  private async authenticate(socket: Socket): Promise<string | null> {
    const token = (socket.handshake.auth as { token?: unknown } | undefined)
      ?.token;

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

      return user?.isActive ? userId : null;
    } catch (error) {
      this.logger.debug(
        `Realtime handshake rejected: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }
}
