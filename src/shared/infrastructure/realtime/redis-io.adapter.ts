import { type INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis, { type RedisOptions } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';

export const CLUSTER_REPLY_TIMEOUT_MS = 2_000;

class RedisWithHandledRejections extends Redis {
  sendCommand(...args: Parameters<Redis['sendCommand']>): unknown {
    const reply = super.sendCommand(...args);
    Promise.resolve(reply).catch(() => undefined);
    return reply;
  }
}

export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private readonly publisher: Redis;
  private readonly subscriber: Redis;

  constructor(app: INestApplicationContext, connection: RedisOptions) {
    super(app);
    this.publisher = new RedisWithHandledRejections({
      ...connection,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
    });
    this.subscriber = new RedisWithHandledRejections({
      ...connection,
      maxRetriesPerRequest: null,
    });
    this.reportConnection(this.publisher, 'publisher');
    this.reportConnection(this.subscriber, 'subscriber');
  }

  createIOServer(port: number, options?: ServerOptions): Server {
    const server = super.createIOServer(port, options) as Server;
    server.adapter(
      createAdapter(this.publisher, this.subscriber, {
        requestsTimeout: CLUSTER_REPLY_TIMEOUT_MS,
      }),
    );
    return server;
  }

  async dispose(): Promise<void> {
    await super.dispose();
    this.publisher.disconnect();
    this.subscriber.disconnect();
  }

  private reportConnection(client: Redis, role: string): void {
    let failing = false;
    client.on('error', (error: Error) => {
      if (!failing) {
        this.logger.warn(`Realtime Redis ${role} failed: ${error.message}`);
      }
      failing = true;
    });
    client.on('ready', () => {
      if (failing) this.logger.log(`Realtime Redis ${role} recovered`);
      failing = false;
    });
  }
}
