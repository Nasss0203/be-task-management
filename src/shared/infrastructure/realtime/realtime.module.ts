import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseModule } from 'src/database/database.module';
import { IdentityModule } from 'src/modules/identity/identity.module';
import { PermissionModule } from 'src/modules/permission/permission.module';
import {
  ADMIN_CHANGE_NOTIFIER,
  REALTIME_PUBLISHER,
} from 'src/shared/application/ports/realtime-publisher.port';

import { AdminChangeBroadcaster } from './admin-change.broadcaster';
import { AdminChangeSubscriber } from './admin-change.subscriber';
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
  ],
  providers: [
    RealtimeGateway,
    { provide: REALTIME_PUBLISHER, useClass: SocketIoRealtimePublisher },
    AdminChangeBroadcaster,
    AdminChangeSubscriber,
    { provide: ADMIN_CHANGE_NOTIFIER, useExisting: AdminChangeBroadcaster },
  ],
  exports: [REALTIME_PUBLISHER, ADMIN_CHANGE_NOTIFIER],
})
export class RealtimeModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(SocketIdMiddleware).forRoutes('{*splat}');
  }
}
