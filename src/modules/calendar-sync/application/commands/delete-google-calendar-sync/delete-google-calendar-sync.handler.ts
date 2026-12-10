import { Inject, Injectable, Logger } from '@nestjs/common';

import { CALENDAR_SYNC_TYPES } from '../../../calendar-sync.types';
import type { GoogleCalendarConnectionRepository } from '../../../domain/repositories/google-calendar-connection.repository';
import type { GoogleCalendarSyncRepository } from '../../../domain/repositories/google-calendar-sync.repository';
import type { GoogleCalendarClient } from '../../ports/google-calendar-client.port';
import { GoogleCalendarAccessTokenService } from '../../services/google-calendar-access-token.service';
import { DeleteGoogleCalendarSyncCommand } from './delete-google-calendar-sync.command';

import {
  REALTIME_PUBLISHER,
  type RealtimePublisher,
  userRoom,
} from 'src/shared/application/ports/realtime-publisher.port';
import { calendarSyncChanged } from 'src/modules/calendar-sync/application/realtime/calendar-sync-realtime.events';

@Injectable()
export class DeleteGoogleCalendarSyncHandler {
  private readonly logger = new Logger(DeleteGoogleCalendarSyncHandler.name);

  constructor(
    @Inject(CALENDAR_SYNC_TYPES.repositories.GoogleCalendarConnectionRepository)
    private readonly connectionRepository: GoogleCalendarConnectionRepository,

    @Inject(CALENDAR_SYNC_TYPES.repositories.GoogleCalendarSyncRepository)
    private readonly syncRepository: GoogleCalendarSyncRepository,

    @Inject(CALENDAR_SYNC_TYPES.ports.GoogleCalendarClient)
    private readonly client: GoogleCalendarClient,

    @Inject(CALENDAR_SYNC_TYPES.services.GoogleCalendarAccessTokenService)
    private readonly accessTokenService: GoogleCalendarAccessTokenService,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(command: DeleteGoogleCalendarSyncCommand): Promise<void> {
    const connection = await this.connectionRepository.findByUserId(
      command.userId,
    );
    const sync = connection
      ? await this.syncRepository.findByConnectionAndDatabase(
          connection.id,
          command.databaseId,
        )
      : null;

    if (!connection || !sync) {
      return;
    }

    await this.syncRepository.delete(sync.id);
    this.realtime.publish(
      userRoom(command.userId),
      calendarSyncChanged(command.databaseId),
    );

    try {
      const accessToken = await this.accessTokenService.issue(connection);

      if (accessToken) {
        await this.client.deleteCalendar(accessToken, sync.googleCalendarId);
      }
    } catch (error) {
      this.logger.warn(
        `Google calendar cleanup failed: ${(error as Error).message}`,
      );
    }
  }
}
