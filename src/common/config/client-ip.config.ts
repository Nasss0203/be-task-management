import type { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { timingSafeEqual } from 'crypto';
import type { NextFunction, Request, Response } from 'express';

const ORIGIN_SECRET_HEADER = 'x-origin-secret';
const PROXIES_WITHOUT_VERCEL = 2;

function isOriginSecret(
  provided: string | string[] | undefined,
  expected: string | undefined,
): boolean {
  if (!expected || typeof provided !== 'string') {
    return false;
  }

  const providedBuffer = Buffer.from(provided, 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');

  return (
    providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

function withoutVercelAddress(forwardedFor: string): string {
  const addresses = forwardedFor.split(',');

  if (addresses.length > PROXIES_WITHOUT_VERCEL) {
    addresses.splice(-PROXIES_WITHOUT_VERCEL, 1);
  }

  return addresses.join(',');
}

export function configureClientIp(
  app: NestExpressApplication,
  configService: ConfigService,
): void {
  const originSecret = configService.get<string>('ORIGIN_SECRET');

  app.set('trust proxy', PROXIES_WITHOUT_VERCEL);
  app.use((request: Request, _response: Response, next: NextFunction) => {
    const forwardedFor = request.headers['x-forwarded-for'];

    if (
      typeof forwardedFor === 'string' &&
      isOriginSecret(request.headers[ORIGIN_SECRET_HEADER], originSecret)
    ) {
      request.headers['x-forwarded-for'] = withoutVercelAddress(forwardedFor);
    }

    delete request.headers[ORIGIN_SECRET_HEADER];
    next();
  });
}
