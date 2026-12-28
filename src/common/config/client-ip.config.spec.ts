import { Controller, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import { authClientOf } from 'src/modules/identity/presentation/http/auth-client';
import request from 'supertest';

import { AuthRateLimit } from '../decorator/rate-limit.decorator';
import { RateLimitGuard } from '../guard/rate-limit.guard';
import { configureClientIp } from './client-ip.config';

const ORIGIN_SECRET = 'origin-secret-for-tests';
const VERCEL = '76.76.21.9';
const CLOUDFRONT = '130.176.0.1';
const VISITOR = '203.0.113.7';

@Controller('login')
class LoginController {
  @Post()
  @AuthRateLimit()
  login(@Req() req: Request) {
    return {
      ip: authClientOf(req).ipAddress,
      seesSecret: 'x-origin-secret' in req.headers,
    };
  }
}

describe('configureClientIp', () => {
  let app: NestExpressApplication;

  const start = async (originSecret?: string) => {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }])],
      controllers: [LoginController],
      providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }],
    }).compile();

    app = module.createNestApplication<NestExpressApplication>();
    configureClientIp(app, new ConfigService({ ORIGIN_SECRET: originSecret }));
    await app.listen(0);
  };

  const login = (headers: Record<string, string>) =>
    request(app.getHttpServer()).post('/login').set(headers);

  afterEach(() => app.close());

  it('counts and records each visitor behind Vercel by their own address', async () => {
    await start(ORIGIN_SECRET);

    for (let visitor = 1; visitor <= 6; visitor += 1) {
      const response = await login({
        'x-forwarded-for': `203.0.113.${visitor}, ${VERCEL}, ${CLOUDFRONT}`,
        'x-origin-secret': ORIGIN_SECRET,
      });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        ip: `203.0.113.${visitor}`,
        seesSecret: false,
      });
    }
  });

  it.each([
    ['no secret header', ORIGIN_SECRET, {}],
    ['a wrong secret', ORIGIN_SECRET, { 'x-origin-secret': 'guess' }],
    [
      'a wrong secret of the same length',
      ORIGIN_SECRET,
      { 'x-origin-secret': 'x'.repeat(ORIGIN_SECRET.length) },
    ],
    ['an empty secret', ORIGIN_SECRET, { 'x-origin-secret': '' }],
    ['a secret the backend lacks', undefined, { 'x-origin-secret': 'guess' }],
    [
      'the text of an unset value',
      undefined,
      { 'x-origin-secret': 'undefined' },
    ],
    ['an empty secret on both sides', '', { 'x-origin-secret': '' }],
  ])(
    'blocks the sixth login of one visitor forging addresses with %s',
    async (_case, originSecret, headers) => {
      await start(originSecret);
      const statuses: number[] = [];

      for (let attempt = 1; attempt <= 6; attempt += 1) {
        const response = await login({
          ...headers,
          'x-forwarded-for': `9.9.9.${attempt}, ${VISITOR}, ${CLOUDFRONT}`,
        });
        statuses.push(response.status);
      }

      expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
    },
  );

  it('records the address in front of CloudFront for a direct request', async () => {
    await start(ORIGIN_SECRET);

    const response = await login({
      'x-forwarded-for': `9.9.9.9, ${VISITOR}, ${CLOUDFRONT}`,
    });

    expect(response.body).toEqual({ ip: VISITOR, seesSecret: false });
  });

  it('uses the connection address when there is no proxy', async () => {
    await start();

    const response = await login({});

    expect((response.body as { ip: string }).ip).toMatch(
      /^(::ffff:127\.0\.0\.1|127\.0\.0\.1|::1)$/,
    );
  });
});
