import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { io, type Socket } from 'socket.io-client';
import {
  IDENTITY_TYPES,
  SystemRole,
} from 'src/modules/identity/identity.types';
import { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';
import { PUBLIC_PAGE_ACCESS } from 'src/shared/application/ports/public-page-access.port';
import { PERSISTENCE_TYPES } from 'src/shared/infrastructure/persistence/persistence.types';

import {
  DRAFT_ACCESS_TTL_MS,
  MAX_DRAFTS_PER_SECOND,
  MAX_GUEST_CONNECTIONS_PER_IP,
  MAX_GUEST_JOINS_PER_MINUTE,
  RealtimeGateway,
} from './realtime.gateway';
import {
  MAX_DRAFT_TEXT_LENGTH,
  REALTIME_EVENT,
  REALTIME_NAMESPACE,
} from './realtime-rooms';
import { SocketIoRealtimePublisher } from './socket-io-realtime.publisher';

const SECRET = 'realtime-test-secret';
const PAGE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_PAGE_ID = '22222222-2222-4222-8222-222222222222';
const BLOCK_ID = '33333333-3333-4333-8333-333333333333';
const ROW_ID = '44444444-4444-4444-8444-444444444444';

describe('RealtimeGateway', () => {
  let app: INestApplication;
  let url: string;
  let jwt: JwtService;
  let gateway: RealtimeGateway;
  const sockets: Socket[] = [];
  const users = new Map<string, { isActive: boolean; username: string }>();
  const roles = new Map<string, SystemRole>();
  const authorize = jest.fn();
  const isPublic = jest.fn<Promise<boolean>, [string]>();
  const afterCommitCallbacks: Array<() => void> = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: SECRET })],
      providers: [
        RealtimeGateway,
        { provide: PUBLIC_PAGE_ACCESS, useValue: { isPublic } },
        SocketIoRealtimePublisher,
        {
          provide: IDENTITY_TYPES.services.FindUserService,
          useValue: {
            findUserById: (id: string) =>
              Promise.resolve(users.get(id) ?? null),
            findSystemRoleById: (id: string) =>
              Promise.resolve(roles.get(id) ?? null),
          },
        },
        { provide: AuthorizationService, useValue: { authorize } },
        {
          provide: PERSISTENCE_TYPES.UnitOfWork,
          useValue: {
            afterCommit: (callback: () => void) =>
              afterCommitCallbacks.push(callback),
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.listen(0);
    const server = app.getHttpServer() as Server;
    const { port } = server.address() as AddressInfo;
    url = `http://127.0.0.1:${port}${REALTIME_NAMESPACE}`;
    jwt = moduleRef.get(JwtService);
    gateway = moduleRef.get(RealtimeGateway);
  });

  beforeEach(() => {
    users.clear();
    roles.clear();
    roles.set('user-a', SystemRole.USER);
    roles.set('user-b', SystemRole.USER);
    users.set('user-admin', { isActive: true, username: 'Admin' });
    roles.set('user-admin', SystemRole.SUPER_ADMIN);
    users.set('user-sysadmin', { isActive: true, username: 'Sys' });
    roles.set('user-sysadmin', SystemRole.SYSTEM_ADMIN);
    users.set('user-a', { isActive: true, username: 'Alice' });
    users.set('user-b', { isActive: true, username: 'Bob' });
    users.set('user-off', { isActive: false, username: 'Inactive' });
    isPublic.mockReset().mockResolvedValue(false);
    authorize.mockReset();
    authorize.mockResolvedValue(true);
    afterCommitCallbacks.length = 0;
  });

  afterEach(() => {
    sockets.splice(0).forEach((socket) => socket.disconnect());
  });

  afterAll(async () => {
    await app.close();
  });

  const connect = (token?: string, forwardedFor?: string) => {
    const socket = io(url, {
      transports: ['websocket'],
      auth: token === undefined ? {} : { token },
      extraHeaders:
        forwardedFor === undefined
          ? undefined
          : { 'x-forwarded-for': forwardedFor },
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    return new Promise<Socket>((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  };

  const tokenFor = (userId: string) => jwt.signAsync({ id: userId });

  const join = (socket: Socket, room: unknown) =>
    socket.emitWithAck('join', { room }) as Promise<{
      ok: boolean;
      code?: string;
    }>;

  const nextEvent = (socket: Socket) =>
    new Promise<unknown>((resolve) => socket.once(REALTIME_EVENT, resolve));

  const fillGuestSlots = (forwardedFor: string) =>
    Promise.all(
      Array.from({ length: MAX_GUEST_CONNECTIONS_PER_IP }, () =>
        connect(undefined, forwardedFor),
      ),
    );

  const connectWhenFreed = async (forwardedFor: string) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await connect(undefined, forwardedFor);
      } catch (error) {
        if (attempt >= 20) throw error;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    }
  };

  describe('admin room', () => {
    const event = {
      type: 'admin.changed',
      payload: { kind: 'limit-requests' },
    };

    it('delivers admin events to active SUPER_ADMIN and SYSTEM_ADMIN sockets', async () => {
      const admin = await connect(await tokenFor('user-admin'));
      const sysadmin = await connect(await tokenFor('user-sysadmin'));
      const received = Promise.all([nextEvent(admin), nextEvent(sysadmin)]);
      gateway.emitToRoom('admin', event);
      const envelope = { room: 'admin', ...event };
      await expect(received).resolves.toEqual([envelope, envelope]);
    });

    it.each(['user-a', 'user-admin'])(
      'keeps USER and demoted admin %s out of admin events',
      async (userId) => {
        roles.set(userId, SystemRole.USER);
        const socket = await connect(await tokenFor(userId));
        const marker = { type: 'test.marker', payload: {} };
        const received = nextEvent(socket);
        gateway.emitToRoom('admin', event);
        gateway.emitToRoom('user:' + userId, marker);
        await expect(received).resolves.toEqual({
          room: 'user:' + userId,
          ...marker,
        });
      },
    );

    it('refuses a client join to the admin room', async () => {
      const socket = await connect(await tokenFor('user-a'));
      await expect(join(socket, 'admin')).resolves.toEqual({
        ok: false,
        code: 'REALTIME_INVALID_ROOM',
      });
    });
  });

  describe('guest limits', () => {
    it('caps concurrent guest sockets per client IP and frees a slot on disconnect', async () => {
      const guests = await fillGuestSlots('10.0.0.1');

      await expect(connect(undefined, '10.0.0.1')).rejects.toThrow(
        'REALTIME_TOO_MANY_CONNECTIONS',
      );

      guests[0].disconnect();
      await expect(connectWhenFreed('10.0.0.1')).resolves.toBeDefined();
    });

    it('does not count signed-in sockets from the same IP', async () => {
      users.set('user-ip', { isActive: true, username: 'ip' });
      await fillGuestSlots('10.0.0.2');

      await expect(
        connect(await tokenFor('user-ip'), '10.0.0.2'),
      ).resolves.toBeDefined();
    });

    it('counts guests by the address in front of CloudFront, not by CloudFront or a forged entry', async () => {
      await fillGuestSlots('1.1.1.1, 10.0.0.3, 130.176.0.1');

      await expect(
        connect(undefined, '9.9.9.9, 10.0.0.3, 130.176.0.2'),
      ).rejects.toThrow('REALTIME_TOO_MANY_CONNECTIONS');
      await expect(
        connect(undefined, '10.0.0.4, 130.176.0.1'),
      ).resolves.toBeDefined();
    });

    it('rate limits public joins on a guest socket per minute window', async () => {
      isPublic.mockResolvedValue(true);
      const guest = await connect(undefined, '10.0.0.5');
      const room = 'public-page:' + PAGE_ID;

      for (let i = 0; i < MAX_GUEST_JOINS_PER_MINUTE; i++) {
        await expect(join(guest, room)).resolves.toEqual({ ok: true });
      }
      await expect(join(guest, room)).resolves.toEqual({
        ok: false,
        code: 'REALTIME_RATE_LIMITED',
      });

      const [serverSocket] = await gateway['server'].in(room).fetchSockets();
      (
        serverSocket.data as { guestJoins: { windowStartedAt: number } }
      ).guestJoins.windowStartedAt -= 60_000;
      await expect(join(guest, room)).resolves.toEqual({ ok: true });
    });

    it('does not rate limit public joins of a signed-in socket', async () => {
      isPublic.mockResolvedValue(true);
      users.set('user-join', { isActive: true, username: 'join' });
      const socket = await connect(await tokenFor('user-join'));
      const room = 'public-page:' + PAGE_ID;

      for (let i = 0; i <= MAX_GUEST_JOINS_PER_MINUTE; i++) {
        await expect(join(socket, room)).resolves.toEqual({ ok: true });
      }
    });
  });

  it.each([
    ['an empty token', ''],
    ['a malformed token', 'not-a-jwt'],
  ])('rejects a handshake with %s', async (_label, token) => {
    await expect(connect(token)).rejects.toThrow('REALTIME_UNAUTHENTICATED');
  });

  it.each(['page', 'workspace', 'presence', 'user'])(
    'refuses private %s rooms on a guest connection',
    async (prefix) => {
      const guest = await connect();
      await expect(join(guest, prefix + ':' + PAGE_ID)).resolves.toMatchObject({
        ok: false,
      });
      expect(authorize).not.toHaveBeenCalled();
      expect(isPublic).not.toHaveBeenCalled();
    },
  );

  it.each(['not published', 'unpublished', 'disabled site'])(
    'denies the public room when availability reports %s',
    async () => {
      const guest = await connect();
      await expect(join(guest, 'public-page:' + PAGE_ID)).resolves.toEqual({
        ok: false,
        code: 'REALTIME_FORBIDDEN',
      });
      expect(isPublic).toHaveBeenCalledWith(PAGE_ID);
    },
  );

  it('limits a guest to five public rooms even when joins overlap', async () => {
    const guest = await connect();
    isPublic.mockResolvedValue(true);
    const ids = Array.from(
      { length: 6 },
      (_, i) => 'page:' + PAGE_ID.slice(0, -1) + i,
    );
    const results = await Promise.all(
      ids.map((id) => join(guest, 'public-' + id)),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(5);
    expect(results[5]).toEqual({ ok: false, code: 'REALTIME_FORBIDDEN' });
  });

  it('keeps guests out of user rooms and allows a published page', async () => {
    const guest = await connect();
    const got = jest.fn();
    guest.on(REALTIME_EVENT, got);
    gateway.emitToRoom('user:user-a', {
      type: 'notification.created',
      payload: {},
    });

    isPublic.mockResolvedValue(true);
    const room = 'public-page:' + PAGE_ID;
    await expect(join(guest, room)).resolves.toEqual({ ok: true });
    const received = nextEvent(guest);
    gateway.emitToRoom(room, { type: 'database.changed', payload: {} });
    await expect(received).resolves.toMatchObject({ room });
    expect(got).toHaveBeenCalledTimes(1);
    expect(authorize).not.toHaveBeenCalled();
  });

  it.each([
    [{ type: 'page.blocks-changed', payload: { rowId: null } }, true],
    [
      {
        type: 'database.changed',
        payload: { databaseId: PAGE_ID, scope: 'rows' },
      },
      true,
    ],
    [{ type: 'page.blocks-changed', payload: { rowId: PAGE_ID } }, false],
    [{ type: 'comment.changed', payload: {} }, false],
  ] as const)(
    'forwards only allowed public events after commit: %p',
    async (event, forwarded) => {
      const guest = await connect();
      isPublic.mockResolvedValue(true);
      const publicRoom = 'public-page:' + PAGE_ID;
      await join(guest, publicRoom);
      const received = jest.fn();
      guest.on(REALTIME_EVENT, received);

      app.get(SocketIoRealtimePublisher).publish('page:' + PAGE_ID, event);
      expect(received).not.toHaveBeenCalled();
      if (forwarded) {
        const next = nextEvent(guest);
        afterCommitCallbacks[0]();
        await expect(next).resolves.toEqual({ room: publicRoom, ...event });
      } else {
        isPublic.mockClear();
        afterCommitCallbacks[0]();
        const flush = nextEvent(guest);
        gateway.emitToRoom(publicRoom, { type: 'test.flush', payload: {} });
        await flush;
        expect(isPublic).not.toHaveBeenCalled();
        expect(received).toHaveBeenCalledTimes(1);
      }
    },
  );

  it('suppresses delivery when a joined page is no longer published', async () => {
    const guest = await connect();
    const room = 'public-page:' + PAGE_ID;
    isPublic.mockResolvedValueOnce(true);
    await join(guest, room);
    await expect(
      gateway.emitToPublicPage(PAGE_ID, {
        type: 'page.blocks-changed',
        payload: { rowId: null },
      }),
    ).resolves.toBeUndefined();
    expect(isPublic).toHaveBeenCalledTimes(2);
  });

  it('rejects a token signed with another secret', async () => {
    const forged = await new JwtService({ secret: 'other' }).signAsync({
      id: 'user-a',
    });

    await expect(connect(forged)).rejects.toThrow('REALTIME_UNAUTHENTICATED');
  });

  it('rejects an inactive or unknown user', async () => {
    await expect(connect(await tokenFor('user-off'))).rejects.toThrow(
      'REALTIME_UNAUTHENTICATED',
    );
    await expect(connect(await tokenFor('ghost'))).rejects.toThrow(
      'REALTIME_UNAUTHENTICATED',
    );
  });

  it('joins a page room only after the read permission check passes', async () => {
    const socket = await connect(await tokenFor('user-a'));

    await expect(join(socket, `page:${PAGE_ID}`)).resolves.toEqual({
      ok: true,
    });
    expect(authorize).toHaveBeenCalledWith({
      userId: 'user-a',
      permissions: ['page.read'],
      target: { type: 'page', id: PAGE_ID },
    });

    authorize.mockResolvedValueOnce(false);
    await expect(join(socket, `page:${OTHER_PAGE_ID}`)).resolves.toEqual({
      ok: false,
      code: 'REALTIME_FORBIDDEN',
    });
  });

  it('checks workspace rooms with the workspace read permission', async () => {
    const socket = await connect(await tokenFor('user-a'));

    await join(socket, `workspace:${PAGE_ID}`);

    expect(authorize).toHaveBeenCalledWith(
      expect.objectContaining({
        permissions: ['workspace.read'],
        target: { type: 'workspace', id: PAGE_ID },
      }),
    );
  });

  it.each([
    [`user:user-b`],
    ['page:not-a-uuid'],
    [`teamspace:${PAGE_ID}`],
    [42],
  ])('refuses to join %p', async (room) => {
    const socket = await connect(await tokenFor('user-a'));

    await expect(join(socket, room)).resolves.toEqual({
      ok: false,
      code: 'REALTIME_INVALID_ROOM',
    });
    expect(authorize).not.toHaveBeenCalled();
  });

  it('delivers to the room only after commit and skips the sending socket', async () => {
    const sender = await connect(await tokenFor('user-a'));
    const viewer = await connect(await tokenFor('user-b'));
    const outsider = await connect(await tokenFor('user-b'));
    await join(sender, `page:${PAGE_ID}`);
    await join(viewer, `page:${PAGE_ID}`);

    const senderGot = jest.fn();
    const outsiderGot = jest.fn();
    sender.on(REALTIME_EVENT, senderGot);
    outsider.on(REALTIME_EVENT, outsiderGot);

    const publisher = app.get(SocketIoRealtimePublisher);
    const event = { type: 'page-block.changed', payload: { pageId: PAGE_ID } };
    gateway.emitToRoom(`page:${PAGE_ID}`, event, sender.id);
    await expect(nextEvent(viewer)).resolves.toEqual({
      room: `page:${PAGE_ID}`,
      ...event,
    });

    publisher.publish(`page:${PAGE_ID}`, event);
    expect(afterCommitCallbacks).toHaveLength(1);

    const received = nextEvent(viewer);
    afterCommitCallbacks[0]();
    await expect(received).resolves.toEqual({
      room: `page:${PAGE_ID}`,
      ...event,
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(senderGot).toHaveBeenCalledTimes(1);
    expect(outsiderGot).not.toHaveBeenCalled();
  });

  it('removes every socket of an evicted user from the room after commit', async () => {
    const owner = await connect(await tokenFor('user-a'));
    const firstTab = await connect(await tokenFor('user-b'));
    const secondTab = await connect(await tokenFor('user-b'));
    const room = `page:${PAGE_ID}`;
    await Promise.all([
      join(owner, room),
      join(firstTab, room),
      join(secondTab, room),
    ]);
    const evictedGot = jest.fn();
    firstTab.on(REALTIME_EVENT, evictedGot);
    secondTab.on(REALTIME_EVENT, evictedGot);

    authorize.mockResolvedValue(false);
    app.get(SocketIoRealtimePublisher).evict('user-b', room);
    expect(afterCommitCallbacks).toHaveLength(1);
    afterCommitCallbacks[0]();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(authorize).toHaveBeenLastCalledWith({
      userId: 'user-b',
      permissions: ['page.read'],
      target: { type: 'page', id: PAGE_ID },
    });

    const event = { type: 'page.blocks-changed', payload: { rowId: null } };
    const received = nextEvent(owner);
    gateway.emitToRoom(room, event);
    await expect(received).resolves.toEqual({ room, ...event });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(evictedGot).not.toHaveBeenCalled();
  });

  it('keeps an evicted user in other rooms and its user room', async () => {
    const socket = await connect(await tokenFor('user-b'));
    await join(socket, `page:${OTHER_PAGE_ID}`);

    authorize.mockResolvedValue(false);
    await gateway.removeUserFromRoom('user-b', `page:${PAGE_ID}`);

    const event = { type: 'page.blocks-changed', payload: { rowId: null } };
    const fromPage = nextEvent(socket);
    gateway.emitToRoom(`page:${OTHER_PAGE_ID}`, event);
    await expect(fromPage).resolves.toEqual({
      room: `page:${OTHER_PAGE_ID}`,
      ...event,
    });
    const fromUser = nextEvent(socket);
    gateway.emitToRoom('user:user-b', event);
    await expect(fromUser).resolves.toEqual({ room: 'user:user-b', ...event });
  });

  it('keeps a user who can still read the room after a share is removed', async () => {
    const socket = await connect(await tokenFor('user-b'));
    const room = `page:${PAGE_ID}`;
    await join(socket, room);

    await gateway.removeUserFromRoom('user-b', room);

    const event = { type: 'page.blocks-changed', payload: { rowId: null } };
    const received = nextEvent(socket);
    gateway.emitToRoom(room, event);
    await expect(received).resolves.toEqual({ room, ...event });
  });

  describe('revalidation after a permission change', () => {
    const WORKSPACE_ID = '55555555-5555-4555-8555-555555555555';
    const event = { type: 'page.blocks-changed', payload: { rowId: null } };
    const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

    const deliveredTo = async (socket: Socket, room: string) => {
      const got = jest.fn();
      socket.on(REALTIME_EVENT, got);
      gateway.emitToRoom(room, event);
      await settle();
      socket.off(REALTIME_EVENT, got);
      return got.mock.calls.length > 0;
    };

    it('removes a user who lost access from page and presence rooms but keeps its user room', async () => {
      const firstTab = await connect(await tokenFor('user-b'));
      const secondTab = await connect(await tokenFor('user-b'));
      for (const tab of [firstTab, secondTab]) {
        await join(tab, `page:${PAGE_ID}`);
        await join(tab, `presence:${PAGE_ID}`);
        await join(tab, `workspace:${WORKSPACE_ID}`);
      }

      authorize.mockReset();
      authorize.mockResolvedValue(false);
      await gateway.revalidateUser('user-b');

      expect(authorize).toHaveBeenCalledTimes(3);
      for (const tab of [firstTab, secondTab]) {
        expect(await deliveredTo(tab, `page:${PAGE_ID}`)).toBe(false);
        expect(await deliveredTo(tab, `presence:${PAGE_ID}`)).toBe(false);
        expect(await deliveredTo(tab, `workspace:${WORKSPACE_ID}`)).toBe(false);
        expect(await deliveredTo(tab, 'user:user-b')).toBe(true);
      }
    });

    it('still evicts local sockets when another instance does not answer', async () => {
      const socket = await connect(await tokenFor('user-b'));
      const room = `page:${PAGE_ID}`;
      const adapter = gateway['server'].adapter as unknown as {
        fetchSockets(options: {
          flags?: { local?: boolean };
        }): Promise<unknown[]>;
      };
      const fetchLocal = adapter.fetchSockets.bind(
        adapter,
      ) as typeof adapter.fetchSockets;
      const fetch = jest
        .spyOn(adapter, 'fetchSockets')
        .mockImplementation((options) =>
          options.flags?.local
            ? fetchLocal(options)
            : Promise.reject(new Error('timeout reached')),
        );

      try {
        await join(socket, room);
        authorize.mockResolvedValue(false);
        await gateway.revalidateUser('user-b');
        expect(await deliveredTo(socket, room)).toBe(false);

        authorize.mockResolvedValue(true);
        await join(socket, room);
        authorize.mockResolvedValue(false);
        await gateway.revalidateRoom(room);
        expect(await deliveredTo(socket, room)).toBe(false);
      } finally {
        fetch.mockRestore();
      }
    });

    it('keeps a user in rooms it can still read through another path', async () => {
      const socket = await connect(await tokenFor('user-b'));
      await join(socket, `page:${PAGE_ID}`);
      await join(socket, `workspace:${WORKSPACE_ID}`);

      authorize.mockImplementation(({ target }: { target: { type: string } }) =>
        Promise.resolve(target.type === 'page'),
      );
      await gateway.revalidateUser('user-b');

      expect(await deliveredTo(socket, `page:${PAGE_ID}`)).toBe(true);
      expect(await deliveredTo(socket, `workspace:${WORKSPACE_ID}`)).toBe(
        false,
      );
    });

    it('revalidates a room and removes only the users who lost access', async () => {
      const alice = await connect(await tokenFor('user-a'));
      const bobFirst = await connect(await tokenFor('user-b'));
      const bobSecond = await connect(await tokenFor('user-b'));
      const room = `page:${PAGE_ID}`;
      await Promise.all([
        join(alice, room),
        join(bobFirst, room),
        join(bobSecond, room),
      ]);

      authorize.mockReset();
      authorize.mockImplementation(({ userId }: { userId: string }) =>
        Promise.resolve(userId === 'user-a'),
      );
      await gateway.revalidateRoom(room);

      expect(authorize).toHaveBeenCalledTimes(2);
      expect(await deliveredTo(alice, room)).toBe(true);
      expect(await deliveredTo(bobFirst, room)).toBe(false);
      expect(await deliveredTo(bobSecond, room)).toBe(false);
    });
  });

  it('puts every socket of a user in its user room', async () => {
    const first = await connect(await tokenFor('user-a'));
    const second = await connect(await tokenFor('user-a'));
    const event = { type: 'notification.created', payload: {} };

    const both = Promise.all([nextEvent(first), nextEvent(second)]);
    gateway.emitToRoom('user:user-a', event);

    const envelope = { room: 'user:user-a', ...event };
    await expect(both).resolves.toEqual([envelope, envelope]);
  });

  it('checks presence rooms with the page read permission', async () => {
    const socket = await connect(await tokenFor('user-a'));

    await join(socket, 'presence:' + PAGE_ID);

    expect(authorize).toHaveBeenCalledWith({
      userId: 'user-a',
      permissions: ['page.read'],
      target: { type: 'page', id: PAGE_ID },
    });
  });

  it('deduplicates users and broadcasts page presence on join, disconnect and leave', async () => {
    const alice = await connect(await tokenFor('user-a'));
    const bob = await connect(await tokenFor('user-b'));
    const secondBob = await connect(await tokenFor('user-b'));
    const room = 'presence:' + PAGE_ID;
    const first = { id: 'user-a', username: 'Alice' };
    const second = { id: 'user-b', username: 'Bob' };
    const envelope = (viewers: Array<typeof first>) => ({
      room,
      type: 'page.viewers',
      payload: { viewers },
    });

    await join(alice, room);
    const joined = nextEvent(alice);
    await join(bob, room);
    await expect(joined).resolves.toEqual(envelope([first, second]));

    const duplicated = nextEvent(alice);
    await join(secondBob, room);
    await expect(duplicated).resolves.toEqual(envelope([first, second]));

    const disconnected = nextEvent(alice);
    secondBob.disconnect();
    await expect(disconnected).resolves.toEqual(envelope([first, second]));

    const left = nextEvent(alice);
    await bob.emitWithAck('leave', { room });
    await expect(left).resolves.toEqual(envelope([first]));
  });

  it('broadcasts to each presence room on disconnect and ignores data rooms', async () => {
    const alice = await connect(await tokenFor('user-a'));
    const bob = await connect(await tokenFor('user-b'));
    const firstRoom = 'presence:' + PAGE_ID;
    const secondRoom = 'presence:' + OTHER_PAGE_ID;
    const workspace = 'workspace:' + PAGE_ID;
    const dataRoom = 'page:' + PAGE_ID;
    const broadcasts = jest.spyOn(gateway, 'emitToRoom');
    try {
      await join(alice, workspace);
      await join(bob, workspace);
      await join(alice, dataRoom);
      await join(bob, dataRoom);
      authorize.mockResolvedValueOnce(false);
      await join(bob, firstRoom);
      expect(broadcasts).not.toHaveBeenCalled();

      await join(alice, firstRoom);
      await join(alice, secondRoom);
      await join(bob, firstRoom);
      await join(bob, secondRoom);
      broadcasts.mockClear();

      const updated = new Promise<unknown[]>((resolve) => {
        const events: unknown[] = [];
        alice.on(REALTIME_EVENT, (event: unknown) => {
          events.push(event);
          if (events.length === 2) resolve(events);
        });
      });
      bob.disconnect();

      await expect(updated).resolves.toEqual(
        [firstRoom, secondRoom].map((room) => ({
          room,
          type: 'page.viewers',
          payload: { viewers: [{ id: 'user-a', username: 'Alice' }] },
        })),
      );
      expect(broadcasts).toHaveBeenCalledTimes(2);
    } finally {
      broadcasts.mockRestore();
    }
  });

  describe('block drafts', () => {
    const draft = (socket: Socket, body: unknown) =>
      socket.emitWithAck('block.draft', body) as Promise<{
        ok: boolean;
        code?: string;
      }>;

    const joinedPair = async () => {
      const sender = await connect(await tokenFor('user-a'));
      const viewer = await connect(await tokenFor('user-b'));
      await join(sender, `page:${PAGE_ID}`);
      await join(viewer, `page:${PAGE_ID}`);
      authorize.mockClear();
      return { sender, viewer };
    };

    const body = (text = 'Hello') => ({
      pageId: PAGE_ID,
      blockId: BLOCK_ID,
      rowId: ROW_ID,
      text,
    });

    it('relays a draft to the other page viewers with the author, never to the sender', async () => {
      const { sender, viewer } = await joinedPair();
      const senderGot = jest.fn();
      sender.on(REALTIME_EVENT, senderGot);

      const received = nextEvent(viewer);
      await expect(draft(sender, body('Hel'))).resolves.toEqual({ ok: true });
      await expect(received).resolves.toEqual({
        room: `page:${PAGE_ID}`,
        type: 'page.block-draft',
        payload: {
          blockId: BLOCK_ID,
          rowId: ROW_ID,
          text: 'Hel',
          user: { id: 'user-a', username: 'Alice' },
        },
      });
      expect(authorize).toHaveBeenCalledWith({
        userId: 'user-a',
        permissions: ['page_block.update'],
        target: { type: 'page', id: PAGE_ID },
      });

      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(senderGot).not.toHaveBeenCalled();
    });

    it('rejects a draft without edit permission and delivers nothing', async () => {
      const { sender, viewer } = await joinedPair();
      const viewerGot = jest.fn();
      viewer.on(REALTIME_EVENT, viewerGot);
      authorize.mockResolvedValue(false);

      await expect(draft(sender, body())).resolves.toEqual({
        ok: false,
        code: 'REALTIME_FORBIDDEN',
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(viewerGot).not.toHaveBeenCalled();
    });

    it('requires a signed-in socket that joined the page room', async () => {
      const guest = await connect();
      await expect(draft(guest, body())).resolves.toEqual({
        ok: false,
        code: 'REALTIME_UNAUTHENTICATED',
      });

      const outsider = await connect(await tokenFor('user-a'));
      await expect(draft(outsider, body())).resolves.toEqual({
        ok: false,
        code: 'REALTIME_FORBIDDEN',
      });
      expect(authorize).not.toHaveBeenCalled();
    });

    it('rejects malformed or oversized drafts', async () => {
      const { sender } = await joinedPair();
      const invalid = { ok: false, code: 'REALTIME_INVALID_DRAFT' };

      await expect(draft(sender, null)).resolves.toEqual(invalid);
      await expect(
        draft(sender, { ...body(), blockId: 'not-a-uuid' }),
      ).resolves.toEqual(invalid);
      await expect(draft(sender, { ...body(), rowId: 'x' })).resolves.toEqual(
        invalid,
      );
      await expect(draft(sender, { ...body(), text: 5 })).resolves.toEqual(
        invalid,
      );
      await expect(
        draft(sender, body('x'.repeat(MAX_DRAFT_TEXT_LENGTH + 1))),
      ).resolves.toEqual(invalid);
      await expect(draft(sender, { ...body(), rowId: null })).resolves.toEqual({
        ok: true,
      });
    });

    it('rate limits drafts per socket each second', async () => {
      const { sender } = await joinedPair();

      for (let i = 0; i < MAX_DRAFTS_PER_SECOND; i++) {
        await expect(draft(sender, body(String(i)))).resolves.toEqual({
          ok: true,
        });
      }
      await expect(draft(sender, body())).resolves.toEqual({
        ok: false,
        code: 'REALTIME_RATE_LIMITED',
      });

      const [serverSocket] = await gateway['server']
        .in(`page:${PAGE_ID}`)
        .fetchSockets()
        .then((all) => all.filter((socket) => socket.id === sender.id));
      (
        serverSocket.data as { drafts: { windowStartedAt: number } }
      ).drafts.windowStartedAt -= 1_000;
      await expect(draft(sender, body())).resolves.toEqual({ ok: true });
    });

    it('caches the edit permission per page and checks it again after the ttl', async () => {
      const { sender } = await joinedPair();

      await draft(sender, body('a'));
      await draft(sender, body('ab'));
      await draft(sender, body('abc'));
      expect(authorize).toHaveBeenCalledTimes(1);

      const [serverSocket] = await gateway['server']
        .in(`page:${PAGE_ID}`)
        .fetchSockets()
        .then((all) => all.filter((socket) => socket.id === sender.id));
      const access = (
        serverSocket.data as {
          draftAccess: Map<string, { checkedAt: number }>;
        }
      ).draftAccess.get(PAGE_ID)!;
      access.checkedAt -= DRAFT_ACCESS_TTL_MS;

      authorize.mockResolvedValue(false);
      await expect(draft(sender, body('abcd'))).resolves.toEqual({
        ok: false,
        code: 'REALTIME_FORBIDDEN',
      });
      expect(authorize).toHaveBeenCalledTimes(2);
    });
  });

  it('cannot leave its own user room', async () => {
    const socket = await connect(await tokenFor('user-a'));

    await expect(
      socket.emitWithAck('leave', { room: 'user:user-a' }),
    ).resolves.toEqual({ ok: false, code: 'REALTIME_INVALID_ROOM' });
  });
});
