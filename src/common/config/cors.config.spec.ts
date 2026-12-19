import {
  Controller,
  Get,
  HttpCode,
  INestApplication,
  Logger,
  Post,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { type Server } from 'node:http';
import request from 'supertest';

import { ErrorCode } from '../constants/error-code.constant';
import { HttpExceptionFilter } from '../filter/http-exception';
import { createCorsOptions } from './cors.config';

const FRONTEND_ORIGIN = 'https://app.example.com';
const handler = jest.fn(() => ({ ok: true }));

@Controller('probe')
class ProbeController {
  @Get()
  read() {
    return handler();
  }

  @Post()
  @HttpCode(200)
  write() {
    return handler();
  }
}

describe('createCorsOptions', () => {
  let app: INestApplication<Server>;
  const logError = jest.spyOn(Logger.prototype, 'error');

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ProbeController],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
    app.enableCors(
      createCorsOptions(
        new ConfigService({
          NODE_ENV: 'production',
          FRONTEND_URL: FRONTEND_ORIGIN,
        }),
      ),
    );
    await app.init();
  });

  beforeEach(() => {
    handler.mockClear();
    logError.mockReset().mockImplementation(() => undefined);
  });

  afterAll(async () => {
    logError.mockRestore();
    await app.close();
  });

  it.each(['options', 'get', 'post'] as const)(
    'rejects %s from an unknown origin with 403 before the handler runs',
    async (method) => {
      const response = await request(app.getHttpServer())
        [method]('/probe')
        .set('Origin', 'https://evil.example')
        .set('Access-Control-Request-Method', 'POST');

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({
        statusCode: 403,
        code: ErrorCode.FORBIDDEN,
        message: 'Request origin is not allowed',
      });
      expect(response.headers).not.toHaveProperty(
        'access-control-allow-origin',
      );
      expect(handler).not.toHaveBeenCalled();
      expect(logError).not.toHaveBeenCalled();
    },
  );

  it('answers the preflight of the frontend with 204', async () => {
    const response = await request(app.getHttpServer())
      .options('/probe')
      .set('Origin', FRONTEND_ORIGIN)
      .set('Access-Control-Request-Method', 'PATCH');

    expect(response.status).toBe(204);
    expect(response.headers).toMatchObject({
      'access-control-allow-origin': FRONTEND_ORIGIN,
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET,HEAD,PUT,PATCH,POST,DELETE',
    });
  });

  it('lets requests without an origin through', async () => {
    const response = await request(app.getHttpServer()).get('/probe');

    expect(response.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
