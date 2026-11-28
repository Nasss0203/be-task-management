import { SUBSCRIPTION_EXPIRY_QUEUE } from 'src/modules/billing/infrastructure/queue/subscription-expiry-queue.constants';
import { GOOGLE_CALENDAR_SYNC_QUEUE } from 'src/modules/calendar-sync/infrastructure/queue/google-calendar-sync-queue.constants';
import {
  SLACK_DELIVERY_QUEUE,
  SLACK_UNFURL_QUEUE,
} from 'src/modules/slack-integration/infrastructure/queue/slack-delivery-queue.constants';
import { TEMPLATE_THUMBNAIL_QUEUE } from 'src/modules/template/infrastructure/queue/template-thumbnail-queue.constants';
import { WORKSPACE_EXPORT_QUEUE } from 'src/modules/workspace-export/infrastructure/queue/workspace-export-queue.constants';

export const ADMIN_MONITORED_QUEUES = [
  SUBSCRIPTION_EXPIRY_QUEUE,
  GOOGLE_CALENDAR_SYNC_QUEUE,
  SLACK_DELIVERY_QUEUE,
  SLACK_UNFURL_QUEUE,
  TEMPLATE_THUMBNAIL_QUEUE,
  WORKSPACE_EXPORT_QUEUE,
] as const;
