import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';

export const HEALTH_CHECK_TIMEOUT_MS = 2_000;

@Injectable()
export class HealthService implements OnModuleDestroy {
  private readonly logger = new Logger(HealthService.name);
  private readonly redis: Redis;
  private currentCheck?: Promise<boolean>;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    configService: ConfigService,
  ) {
    this.redis = new Redis({
      host: configService.get<string>('REDIS_HOST', '127.0.0.1'),
      port: Number(configService.get<string>('REDIS_PORT', '6379')),
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      commandTimeout: HEALTH_CHECK_TIMEOUT_MS,
    });
    this.redis.on('error', () => undefined);
  }

  isHealthy(): Promise<boolean> {
    this.currentCheck ??= this.checkDependencies().finally(() => {
      this.currentCheck = undefined;
    });
    return this.currentCheck;
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }

  private async checkDependencies(): Promise<boolean> {
    const results = await Promise.all([
      this.isAvailable('Database', () => this.dataSource.query('SELECT 1')),
      this.isAvailable('Redis', () => this.redis.ping()),
    ]);
    return results.every(Boolean);
  }

  private async isAvailable(
    name: string,
    probe: () => Promise<unknown>,
  ): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('timeout')),
        HEALTH_CHECK_TIMEOUT_MS,
      );
    });

    try {
      await Promise.race([probe(), timeout]);
      return true;
    } catch {
      this.logger.warn(`${name} health check failed`);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
