import { ConfigService } from '@nestjs/config';

export const createRedisConnection = (configService: ConfigService) => ({
  host: configService.get<string>('REDIS_HOST', '127.0.0.1'),
  port: Number(configService.get<string>('REDIS_PORT', '6379')),
});
