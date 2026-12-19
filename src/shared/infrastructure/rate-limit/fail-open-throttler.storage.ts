import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { RedisOptions } from 'ioredis';

export const RATE_LIMIT_REDIS_TIMEOUT_MS = 500;

export class FailOpenThrottlerStorage extends ThrottlerStorageRedisService {
  private readonly logger = new Logger(FailOpenThrottlerStorage.name);
  private failing = false;

  constructor(connection: RedisOptions) {
    super({
      ...connection,
      commandTimeout: RATE_LIMIT_REDIS_TIMEOUT_MS,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
    });
    this.redis.on('error', () => undefined);
  }

  async increment(
    ...args: Parameters<ThrottlerStorage['increment']>
  ): ReturnType<ThrottlerStorage['increment']> {
    try {
      const record = await super.increment(...args);
      if (this.failing) this.logger.log('Rate limiting is active again');
      this.failing = false;
      return record;
    } catch (error) {
      if (!this.failing) {
        this.logger.warn(
          'Rate limiting is off because Redis failed: ' +
            (error instanceof Error ? error.message : String(error)),
        );
      }
      this.failing = true;
      return {
        totalHits: 0,
        timeToExpire: 0,
        isBlocked: false,
        timeToBlockExpire: 0,
      };
    }
  }
}
