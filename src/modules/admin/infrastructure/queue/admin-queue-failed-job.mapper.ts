import type { Job } from 'bullmq';

import {
  ADMIN_QUEUE_FAILED_REASON_LENGTH,
  type AdminQueueFailedJob,
} from '../../application/ports/admin-queue-reader.port';

export function toAdminQueueFailedJob(job: Job): AdminQueueFailedJob {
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
