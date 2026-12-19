import { ForbiddenException } from '@nestjs/common';
import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { ConfigService } from '@nestjs/config';
import { isAllowedFrontendOrigin } from './frontend-origin.config';

export const createCorsOptions = (
  configService: ConfigService,
): CorsOptions => ({
  origin: (
    origin: string | undefined,
    callback: (error: Error | null, allowed?: boolean) => void,
  ) => {
    if (isAllowedFrontendOrigin(configService, origin)) {
      callback(null, true);
      return;
    }

    callback(new ForbiddenException('Request origin is not allowed'));
  },
  methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
  preflightContinue: false,
  optionsSuccessStatus: 204,
  credentials: true,
});
