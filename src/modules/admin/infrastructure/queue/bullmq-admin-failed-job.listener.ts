import { InjectQueue } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { type Queue, QueueEvents } from 'bullmq';

import { SUBSCRIPTION_EXPIRY_QUEUE } from 'src/modules/billing/infrastructure/queue/subscription-expiry-queue.constants';
import { GOOGLE_CALENDAR_SYNC_QUEUE } from 'src/modules/calendar-sync/infrastructure/queue/google-calendar-sync-queue.constants';
import {
  SLACK_DELIVERY_QUEUE,
  SLACK_UNFURL_QUEUE,
} from 'src/modules/slack-integration/infrastructure/queue/slack-delivery-queue.constants';
import { TEMPLATE_THUMBNAIL_QUEUE } from 'src/modules/template/infrastructure/queue/template-thumbnail-queue.constants';
import { WORKSPACE_EXPORT_QUEUE } from 'src/modules/workspace-export/infrastructure/queue/workspace-export-queue.constants';
import {
  ADMIN_CHANGE_NOTIFIER,
  type AdminChangeNotifier,
} from 'src/shared/application/ports/realtime-publisher.port';

@Injectable()
export class BullMqAdminFailedJobListener
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(BullMqAdminFailedJobListener.name);
  private readonly queues: Queue[];
  private listeners: QueueEvents[] = [];

  constructor(
    @InjectQueue(SUBSCRIPTION_EXPIRY_QUEUE) subscriptionExpiry: Queue,
    @InjectQueue(GOOGLE_CALENDAR_SYNC_QUEUE) googleCalendarSync: Queue,
    @InjectQueue(SLACK_DELIVERY_QUEUE) slackDelivery: Queue,
    @InjectQueue(SLACK_UNFURL_QUEUE) slackUnfurl: Queue,
    @InjectQueue(TEMPLATE_THUMBNAIL_QUEUE) templateThumbnail: Queue,
    @InjectQueue(WORKSPACE_EXPORT_QUEUE) workspaceExport: Queue,
    @Inject(ADMIN_CHANGE_NOTIFIER)
    private readonly notifier: AdminChangeNotifier,
  ) {
    this.queues = [
      subscriptionExpiry,
      googleCalendarSync,
      slackDelivery,
      slackUnfurl,
      templateThumbnail,
      workspaceExport,
    ];
  }

  onModuleInit(): void {
    this.listeners = this.queues.map((queue) => {
      const listener = new QueueEvents(queue.name, {
        connection: queue.opts.connection,
        prefix: queue.opts.prefix,
      });
      listener.on('failed', () => this.notifier.notify('jobs'));
      listener.on('error', (error: Error) =>
        this.logger.warn(
          `Failed-job listener for ${queue.name}: ${error.message}`,
        ),
      );
      return listener;
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.listeners.map((listener) => listener.close()));
    this.listeners = [];
  }
}
