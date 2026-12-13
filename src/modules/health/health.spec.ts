import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, HttpAdapterHost, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { Server } from 'node:http';
import request from 'supertest';
import { IS_PUBLIC_KEY } from 'src/common/decorator/public.decorator';
import { HttpExceptionFilter } from 'src/common/filter/http-exception';
import { RateLimitGuard } from 'src/common/guard/rate-limit.guard';
import { HealthController } from './health.controller';
import { HEALTH_CHECK_TIMEOUT_MS, HealthService } from './health.service';

const mockPing = jest.fn<Promise<string>, []>();
const mockDisconnect = jest.fn();

jest.mock('ioredis', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    on: jest.fn(),
    ping: mockPing,
    disconnect: mockDisconnect,
  })),
}));

@Injectable()
class RequirePublicGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector.get<boolean>(IS_PUBLIC_KEY, context.getHandler())) {
      return true;
    }
    throw new UnauthorizedException();
  }
}

describe('Health check', () => {
  const query = jest.fn<Promise<unknown>, [string]>();
  let app: INestApplication<Server>;

  beforeEach(async () => {
    query.mockReset().mockResolvedValue([{ '?column?': 1 }]);
    mockPing.mockReset().mockResolvedValue('PONG');
    mockDisconnect.mockClear();

    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1 }])],
      controllers: [HealthController],
      providers: [
        HealthService,
        { provide: getDataSourceToken(), useValue: { query } },
        {
          provide: ConfigService,
          useValue: { get: (_key: string, fallback: string) => fallback },
        },
        { provide: APP_GUARD, useClass: RateLimitGuard },
        { provide: APP_GUARD, useClass: RequirePublicGuard },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useLogger(false);
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
    await app.init();
  });

  afterEach(async () => {
    jest.useRealTimers();
    await app.close();
  });

  it('returns 200 without login and is not rate limited', async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await request(app.getHttpServer()).get('/health');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
    }
  });

  it.each([
    ['database', () => query.mockRejectedValue(new Error('db-host refused'))],
    [
      'Redis',
      () => mockPing.mockRejectedValue(new Error('redis-host refused')),
    ],
  ])('returns 503 without internal details when %s fails', async (_, fail) => {
    fail();

    const response = await request(app.getHttpServer()).get('/health');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ message: 'Service unavailable' });
    expect(response.text).not.toMatch(/db-host|redis-host|database|redis/i);
  });

  it('stays live without login when the database and Redis fail', async () => {
    query.mockRejectedValue(new Error('refused'));
    mockPing.mockRejectedValue(new Error('refused'));

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await request(app.getHttpServer()).get('/health/live');
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
    }
    expect(query).not.toHaveBeenCalled();
    expect(mockPing).not.toHaveBeenCalled();
  });

  it('returns 200 again after a failed dependency recovers', async () => {
    query.mockRejectedValueOnce(new Error('refused'));

    await request(app.getHttpServer()).get('/health').expect(503);
    await request(app.getHttpServer()).get('/health').expect(200);
  });

  it.each([
    ['database', () => query.mockReturnValue(new Promise(() => undefined))],
    ['Redis', () => mockPing.mockReturnValue(new Promise(() => undefined))],
  ])('is unhealthy once the timeout passes when %s hangs', async (_, hang) => {
    hang();
    jest.useFakeTimers();
    let result: boolean | undefined;
    void app
      .get(HealthService)
      .isHealthy()
      .then((healthy) => {
        result = healthy;
      });

    await jest.advanceTimersByTimeAsync(HEALTH_CHECK_TIMEOUT_MS - 1);
    expect(result).toBeUndefined();

    await jest.advanceTimersByTimeAsync(1);
    expect(result).toBe(false);
  });

  it('shares one check between concurrent requests', async () => {
    const service = app.get(HealthService);

    await Promise.all([service.isHealthy(), service.isHealthy()]);
    expect(query).toHaveBeenCalledTimes(1);
    expect(mockPing).toHaveBeenCalledTimes(1);

    await service.isHealthy();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('closes its Redis connection on shutdown', () => {
    app.get(HealthService).onModuleDestroy();

    expect(mockDisconnect).toHaveBeenCalledTimes(1);
  });
});
