import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';

import { SUBSCRIPTION_EXPIRY_QUEUE } from 'src/modules/billing/infrastructure/queue/subscription-expiry-queue.constants';
import { GOOGLE_CALENDAR_SYNC_QUEUE } from 'src/modules/calendar-sync/infrastructure/queue/google-calendar-sync-queue.constants';
import {
  SLACK_DELIVERY_QUEUE,
  SLACK_UNFURL_QUEUE,
} from 'src/modules/slack-integration/infrastructure/queue/slack-delivery-queue.constants';
import { TEMPLATE_THUMBNAIL_QUEUE } from 'src/modules/template/infrastructure/queue/template-thumbnail-queue.constants';

import {
  ADMIN_QUEUE_FAILED_REASON_LENGTH,
  ADMIN_QUEUE_RECENT_FAILURES,
  type AdminQueueFailedJob,
  type AdminQueueReader,
  type AdminQueueSnapshot,
} from '../../application/ports/admin-queue-reader.port';

@Injectable()
export class BullMqAdminQueueReader implements AdminQueueReader {
  private readonly queues: Queue[];

  constructor(
    @InjectQueue(SUBSCRIPTION_EXPIRY_QUEUE) subscriptionExpiry: Queue,
    @InjectQueue(GOOGLE_CALENDAR_SYNC_QUEUE) googleCalendarSync: Queue,
    @InjectQueue(SLACK_DELIVERY_QUEUE) slackDelivery: Queue,
    @InjectQueue(SLACK_UNFURL_QUEUE) slackUnfurl: Queue,
    @InjectQueue(TEMPLATE_THUMBNAIL_QUEUE) templateThumbnail: Queue,
  ) {
    this.queues = [
      subscriptionExpiry,
      googleCalendarSync,
      slackDelivery,
      slackUnfurl,
      templateThumbnail,
    ];
  }

  async readQueues(): Promise<AdminQueueSnapshot[]> {
    const snapshots: AdminQueueSnapshot[] = [];

    for (const queue of this.queues) {
      snapshots.push(await this.readQueue(queue));
    }

    return snapshots;
  }

  private async readQueue(queue: Queue): Promise<AdminQueueSnapshot> {
    const [counts, paused, schedulers, failedJobs] = await Promise.all([
      queue.getJobCounts(
        'waiting',
        'active',
        'delayed',
        'prioritized',
        'waiting-children',
        'completed',
        'failed',
      ),
      queue.isPaused(),
      queue.getJobSchedulersCount(),
      queue.getFailed(0, ADMIN_QUEUE_RECENT_FAILURES - 1),
    ]);

    return {
      name: queue.name,
      paused,
      schedulers,
      counts: {
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        delayed: counts.delayed ?? 0,
        prioritized: counts.prioritized ?? 0,
        waitingChildren: counts['waiting-children'] ?? 0,
        completed: counts.completed ?? 0,
        failed: counts.failed ?? 0,
      },
      recentFailures: failedJobs
        .filter((job): job is Job => Boolean(job))
        .map((job) => this.toFailedJob(job)),
    };
  }

  private toFailedJob(job: Job): AdminQueueFailedJob {
    return {
      id: job.id ?? null,
      name: job.name,
      attemptsMade: job.attemptsMade,
      failedAt: job.finishedOn ? new Date(job.finishedOn) : null,
      failedReason: job.failedReason
        ? job.failedReason.slice(0, ADMIN_QUEUE_FAILED_REASON_LENGTH)
        : null,
    };
  }
}
