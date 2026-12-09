import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseModule } from 'src/database/database.module';
import { ContentModule } from 'src/modules/content/content.module';
import { PublicPageRealtimeAccess } from './public-page-realtime-access';
import { IdentityModule } from 'src/modules/identity/identity.module';
import { PermissionModule } from 'src/modules/permission/permission.module';
import { REALTIME_PUBLISHER } from 'src/shared/application/ports/realtime-publisher.port';

import { RealtimeGateway } from './realtime.gateway';
import { SocketIdMiddleware } from './socket-id.middleware';
import { SocketIoRealtimePublisher } from './socket-io-realtime.publisher';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_ACCESS_TOKEN_SECRET'),
      }),
    }),
    DatabaseModule,
    IdentityModule,
    PermissionModule,
    ContentModule,
  ],
  providers: [
    RealtimeGateway,
    PublicPageRealtimeAccess,
    { provide: REALTIME_PUBLISHER, useClass: SocketIoRealtimePublisher },
  ],
  exports: [REALTIME_PUBLISHER],
})
export class RealtimeModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(SocketIdMiddleware).forRoutes('{*splat}');
  }
}
