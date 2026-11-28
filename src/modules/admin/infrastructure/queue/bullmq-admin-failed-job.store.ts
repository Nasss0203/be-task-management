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
import { WORKSPACE_EXPORT_QUEUE } from 'src/modules/workspace-export/infrastructure/queue/workspace-export-queue.constants';

import type {
  AdminFailedJobPage,
  AdminFailedJobRetryOutcome,
  AdminFailedJobStore,
} from '../../application/ports/admin-failed-job-store.port';
import { toAdminQueueFailedJob } from './admin-queue-failed-job.mapper';

@Injectable()
export class BullMqAdminFailedJobStore implements AdminFailedJobStore {
  private readonly queues: Queue[];

  constructor(
    @InjectQueue(SUBSCRIPTION_EXPIRY_QUEUE) subscriptionExpiry: Queue,
    @InjectQueue(GOOGLE_CALENDAR_SYNC_QUEUE) googleCalendarSync: Queue,
    @InjectQueue(SLACK_DELIVERY_QUEUE) slackDelivery: Queue,
    @InjectQueue(SLACK_UNFURL_QUEUE) slackUnfurl: Queue,
    @InjectQueue(TEMPLATE_THUMBNAIL_QUEUE) templateThumbnail: Queue,
    @InjectQueue(WORKSPACE_EXPORT_QUEUE) workspaceExport: Queue,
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

  async readFailedJobs(
    queueName: string,
    start: number,
    end: number,
  ): Promise<AdminFailedJobPage | null> {
    const queue = this.findQueue(queueName);

    if (!queue) {
      return null;
    }

    const [total, jobs] = await Promise.all([
      queue.getFailedCount(),
      queue.getFailed(start, end),
    ]);

    return {
      total,
      jobs: jobs
        .filter((job): job is Job => Boolean(job))
        .map((job) => toAdminQueueFailedJob(job)),
    };
  }

  async retryFailedJob(
    queueName: string,
    jobId: string,
  ): Promise<AdminFailedJobRetryOutcome> {
    const queue = this.findQueue(queueName);

    if (!queue) {
      return { kind: 'QUEUE_NOT_FOUND' };
    }

    const job = await queue.getJob(jobId);

    if (!job) {
      return { kind: 'JOB_NOT_FOUND' };
    }

    if (!(await job.isFailed())) {
      return { kind: 'NOT_FAILED' };
    }

    const snapshot = toAdminQueueFailedJob(job);

    try {
      await job.retry('failed');
    } catch (error) {
      if (!(await job.isFailed())) {
        return { kind: 'NOT_FAILED' };
      }

      throw error;
    }

    return { kind: 'RETRIED', job: snapshot };
  }

  private findQueue(name: string): Queue | undefined {
    return this.queues.find((queue) => queue.name === name);
  }
}
