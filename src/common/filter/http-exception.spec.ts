import {
  ArgumentsHost,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  INestApplication,
  Logger,
  Post,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { type Server } from 'node:http';
import request from 'supertest';

import { ErrorCode } from '../constants/error-code.constant';
import { HttpExceptionFilter } from './http-exception';

@Controller('share')
class FailingController {
  @Get(':token')
  fail() {
    throw new Error('failed');
  }
}

@Controller('upload')
class UploadController {
  @Post()
  upload() {
    return { ok: true };
  }
}

describe('HttpExceptionFilter', () => {
  const reply = jest.fn();
  const filter = new HttpExceptionFilter({
    httpAdapter: {
      reply,
      getRequestUrl: () => '/api/v1/test',
      getRequestMethod: () => 'POST',
    },
  } as unknown as HttpAdapterHost);
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ headersSent: false }),
      getRequest: () => ({ route: { path: '/api/v1/test' } }),
    }),
  } as unknown as ArgumentsHost;

  const logError = jest.spyOn(Logger.prototype, 'error');

  beforeEach(() => {
    reply.mockClear();
    logError.mockReset().mockImplementation(() => undefined);
  });

  afterAll(() => logError.mockRestore());

  it('logs the stack of an unexpected error and keeps the response generic', () => {
    const error = new Error('database is down');

    filter.catch(error, host);

    expect(logError).toHaveBeenCalledWith(
      'POST /api/v1/test failed with 500',
      error.stack,
    );
    const [, body] = reply.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(body).toMatchObject({
      statusCode: 500,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Internal Server Error',
    });
    expect(JSON.stringify(body)).not.toContain('database is down');
  });

  it('logs the route instead of tokens in the URL', async () => {
    const module = await Test.createTestingModule({
      controllers: [FailingController],
    }).compile();
    const app = module.createNestApplication();
    app.useLogger(false);
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
    await app.init();

    try {
      const url = '/api/share/secret-token?code=secret-code';
      const response = await request(app.getHttpServer()).get(url);

      expect(response.status).toBe(500);
      expect(response.body).toMatchObject({ path: url });
      expect(logError).toHaveBeenCalledWith(
        'GET /api/share/:token failed with 500',
        expect.any(String),
      );
      expect(JSON.stringify(logError.mock.calls)).not.toMatch(
        /secret-token|secret-code/,
      );
    } finally {
      await app.close();
    }
  });

  it('does not log the URL when no route matched', () => {
    filter.catch(new Error('failed'), {
      switchToHttp: () => ({
        getResponse: () => ({ headersSent: false }),
        getRequest: () => ({}),
      }),
    } as unknown as ArgumentsHost);

    expect(logError).toHaveBeenCalledWith(
      'POST unmatched route failed with 500',
      expect.any(String),
    );
  });

  it('answers a body over the size limit with 413', async () => {
    const module = await Test.createTestingModule({
      controllers: [UploadController],
    }).compile();
    const app = module.createNestApplication<INestApplication<Server>>();
    app.useLogger(false);
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
    await app.init();

    try {
      const response = await request(app.getHttpServer())
        .post('/upload')
        .send({ content: 'x'.repeat(200 * 1024) });

      expect(response.status).toBe(413);
      expect(response.body).toMatchObject({
        statusCode: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: 'request entity too large',
      });
      expect(logError).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it.each([
    ['statusCode of a payment provider', { statusCode: 402 }],
    ['status of an HTTP client', { status: 401 }],
    ['an exposed server status', { status: 503, expose: true }],
  ])('keeps 500 for an error carrying the %s', (_source, properties) => {
    filter.catch(
      Object.assign(new Error('upstream secret detail'), properties),
      host,
    );

    const [, body, status] = reply.mock.calls[0] as [
      unknown,
      Record<string, unknown>,
      number,
    ];
    expect(status).toBe(500);
    expect(body).toMatchObject({
      statusCode: 500,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Internal Server Error',
    });
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('does not log client errors', () => {
    filter.catch(new HttpException('Nope', HttpStatus.BAD_REQUEST), host);

    expect(logError).not.toHaveBeenCalled();
  });

  it('passes error details through to the response body', () => {
    filter.catch(
      new HttpException(
        {
          code: ErrorCode.WORKSPACE_LIMIT_EXCEEDED,
          message: 'Workspace plan limit reached: MAX_MEMBERS',
          details: { feature: 'MAX_MEMBERS', limit: 5, usage: 5 },
        },
        HttpStatus.FORBIDDEN,
      ),
      host,
    );

    expect(reply).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        statusCode: 403,
        code: ErrorCode.WORKSPACE_LIMIT_EXCEEDED,
        details: { feature: 'MAX_MEMBERS', limit: 5, usage: 5 },
      }),
      403,
    );
  });

  it('leaves details out when the exception has none', () => {
    filter.catch(new HttpException('Nope', HttpStatus.BAD_REQUEST), host);

    const [, body] = reply.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(body).not.toHaveProperty('details');
    expect(body.code).toBe(ErrorCode.BAD_REQUEST);
  });
});
