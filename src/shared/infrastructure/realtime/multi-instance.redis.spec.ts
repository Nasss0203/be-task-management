import { randomInt, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Controller, Get } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Throttle, ThrottlerModule } from '@nestjs/throttler';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { RateLimitGuard } from 'src/common/guard/rate-limit.guard';
import {
  IDENTITY_TYPES,
  SystemRole,
} from 'src/modules/identity/identity.types';
import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { PUBLIC_PAGE_ACCESS } from 'src/shared/application/ports/public-page-access.port';
import { FailOpenThrottlerStorage } from 'src/shared/infrastructure/rate-limit/fail-open-throttler.storage';

import { RealtimeGateway } from './realtime.gateway';
import { REALTIME_EVENT, REALTIME_NAMESPACE } from './realtime-rooms';
import { RedisIoAdapter } from './redis-io.adapter';

const redisUrl = process.env.MULTI_INSTANCE_TEST_REDIS_URL;
const describeRedis = redisUrl ? describe : describe.skip;

const SECRET = 'multi-instance-test-secret';
const event = { type: 'page.blocks-changed', payload: { rowId: null } };

@Controller('limited')
class LimitedController {
  @Get()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  read() {
    return 'ok';
  }
}

type Instance = {
  app: NestExpressApplication;
  gateway: RealtimeGateway;
  url: string;
};

describe('Realtime and rate limiting without Redis', () => {
  it('keeps delivering and evicting on the local instance', async () => {
    const authorize = jest.fn().mockResolvedValue(true);
    const instance = await startInstance(
      { host: '127.0.0.1', port: 1 },
      { authorize, isPublic: jest.fn() },
    );
    const rejections = jest.fn();
    process.on('unhandledRejection', rejections);
    const socket = await connect(instance, 'user-b');

    try {
      const room = `page:${randomUUID()}`;
      await socket.emitWithAck('join', { room });
      await expect(
        deliveries(socket, () => instance.gateway.emitToRoom(room, event)),
      ).resolves.toEqual([{ room, ...event }]);

      authorize.mockResolvedValue(false);
      await instance.gateway.removeUserFromRoom('user-b', room);
      await expect(
        deliveries(socket, () => instance.gateway.emitToRoom(room, event)),
      ).resolves.toEqual([]);

      await request(instance.app.getHttpServer()).get('/limited').expect(200);
    } finally {
      socket.disconnect();
      await instance.app.close();
      await settle();
      process.off('unhandledRejection', rejections);
    }
    expect(rejections).not.toHaveBeenCalled();
  });
});

describeRedis('Two instances sharing one Redis', () => {
  const authorize = jest.fn();
  const isPublic = jest.fn<Promise<boolean>, [string]>();
  const sockets: Socket[] = [];
  let a: Instance;
  let b: Instance;

  beforeAll(async () => {
    const { hostname, port } = new URL(redisUrl!);
    const connection = { host: hostname, port: Number(port) };
    [a, b] = await Promise.all([
      startInstance(connection, { authorize, isPublic }),
      startInstance(connection, { authorize, isPublic }),
    ]);
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const adapter = a.gateway['server'].adapter as unknown as {
        serverCount(): Promise<number>;
      };
      if ((await adapter.serverCount().catch(() => 0)) >= 2) return;
      await settle();
    }
    throw new Error('The instances did not find each other through Redis');
  });

  beforeEach(() => {
    authorize.mockReset().mockResolvedValue(true);
    isPublic.mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(async () => {
    await Promise.all([a?.app.close(), b?.app.close()]);
  });

  const open = async (instance: Instance, userId?: string) => {
    const socket = await connect(instance, userId);
    sockets.push(socket);
    return socket;
  };

  it('delivers an event once to sockets of both instances, except the sender', async () => {
    const room = `page:${randomUUID()}`;
    const sender = await open(a, 'user-a');
    const sameInstance = await open(a, 'user-b');
    const otherInstance = await open(b, 'user-b');
    for (const socket of [sender, sameInstance, otherInstance]) {
      await socket.emitWithAck('join', { room });
    }

    const received = [sender, sameInstance, otherInstance].map((socket) =>
      deliveries(socket),
    );
    b.gateway.emitToRoom(room, event, sender.id);

    await expect(Promise.all(received)).resolves.toEqual([
      [],
      [{ room, ...event }],
      [{ room, ...event }],
    ]);
  });

  it('sends public page changes to guests of another instance only while public', async () => {
    const pageId = randomUUID();
    const room = `public-page:${pageId}`;
    const guest = await open(a);
    await guest.emitWithAck('join', { room });

    await expect(
      deliveries(guest, () => b.gateway.emitToPublicPage(pageId, event)),
    ).resolves.toEqual([{ room, ...event }]);

    isPublic.mockResolvedValue(false);
    await expect(
      deliveries(guest, () => b.gateway.emitToPublicPage(pageId, event)),
    ).resolves.toEqual([]);
  });

  it('lists the viewers of both instances', async () => {
    const room = `presence:${randomUUID()}`;
    const alice = await open(a, 'user-a');
    const bob = await open(b, 'user-b');
    await alice.emitWithAck('join', { room });

    const aliceGot = deliveries(alice);
    const bobGot = deliveries(bob);
    await bob.emitWithAck('join', { room });

    for (const got of [await aliceGot, await bobGot]) {
      const last = got.at(-1) as {
        payload: { viewers: Array<{ id: string }> };
      };
      expect(last.payload.viewers.map(({ id }) => id).sort()).toEqual([
        'user-a',
        'user-b',
      ]);
    }
  });

  it.each([
    [
      'removeUserFromRoom',
      (room: string) => b.gateway.removeUserFromRoom('user-b', room),
    ],
    ['revalidateUser', () => b.gateway.revalidateUser('user-b')],
    ['revalidateRoom', (room: string) => b.gateway.revalidateRoom(room)],
  ])('%s evicts a user connected to another instance', async (_, evict) => {
    const room = `page:${randomUUID()}`;
    const socket = await open(a, 'user-b');
    await socket.emitWithAck('join', { room });

    authorize.mockResolvedValue(false);
    await evict(room);
    await settle();

    await expect(
      deliveries(socket, () => a.gateway.emitToRoom(room, event)),
    ).resolves.toEqual([]);
  });

  it('counts requests of both instances against one limit', async () => {
    const clientIp = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
    const statuses: number[] = [];
    for (const instance of [a, b, a, b, a, b]) {
      const response = await request(instance.app.getHttpServer())
        .get('/limited')
        .set('X-Forwarded-For', clientIp);
      statuses.push(response.status);
    }

    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
  });
});

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 100));
}

async function deliveries(
  socket: Socket,
  act: () => unknown = () => undefined,
): Promise<unknown[]> {
  const received: unknown[] = [];
  const listener = (message: unknown) => received.push(message);
  socket.on(REALTIME_EVENT, listener);
  await act();
  await new Promise((resolve) => setTimeout(resolve, 300));
  socket.off(REALTIME_EVENT, listener);
  return received;
}

async function connect(instance: Instance, userId?: string): Promise<Socket> {
  const token = userId
    ? await instance.app.get(JwtService).signAsync({ id: userId })
    : undefined;
  const socket = io(instance.url, {
    transports: ['websocket'],
    auth: token ? { token } : {},
    reconnection: false,
    forceNew: true,
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}

async function startInstance(
  connection: { host: string; port: number },
  access: { authorize: jest.Mock; isPublic: jest.Mock },
): Promise<Instance> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      JwtModule.register({ secret: SECRET }),
      ThrottlerModule.forRoot({
        throttlers: [{ ttl: 60_000, limit: 300 }],
        storage: new FailOpenThrottlerStorage(connection),
      }),
    ],
    controllers: [LimitedController],
    providers: [
      RealtimeGateway,
      { provide: APP_GUARD, useClass: RateLimitGuard },
      { provide: AuthorizationService, useValue: access },
      { provide: PUBLIC_PAGE_ACCESS, useValue: access },
      {
        provide: IDENTITY_TYPES.services.FindUserService,
        useValue: {
          findUserById: (id: string) =>
            Promise.resolve({ isActive: true, username: id }),
          findSystemRoleById: () => Promise.resolve(SystemRole.USER),
        },
      },
    ],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.useLogger(false);
  app.set('trust proxy', 1);
  app.useWebSocketAdapter(new RedisIoAdapter(app, connection));
  await app.listen(0);
  const { port } = app.getHttpServer().address() as AddressInfo;
  return {
    app,
    gateway: app.get(RealtimeGateway),
    url: `http://127.0.0.1:${port}${REALTIME_NAMESPACE}`,
  };
}
