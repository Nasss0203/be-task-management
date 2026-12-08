import { Injectable, NestMiddleware } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';
import type { NextFunction, Request, Response } from 'express';

export const SOCKET_ID_HEADER = 'x-socket-id';

const SOCKET_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const socketIdStore = new AsyncLocalStorage<string | undefined>();

export function currentSocketId(): string | undefined {
  return socketIdStore.getStore();
}

@Injectable()
export class SocketIdMiddleware implements NestMiddleware {
  use(request: Request, _response: Response, next: NextFunction): void {
    const header = request.headers[SOCKET_ID_HEADER];
    const socketId =
      typeof header === 'string' && SOCKET_ID_PATTERN.test(header)
        ? header
        : undefined;

    socketIdStore.run(socketId, next);
  }
}
