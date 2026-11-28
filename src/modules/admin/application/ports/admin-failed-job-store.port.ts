import type { AdminQueueFailedJob } from './admin-queue-reader.port';

export interface AdminFailedJobPage {
  total: number;
  jobs: AdminQueueFailedJob[];
}

export type AdminFailedJobRetryOutcome =
  | { kind: 'RETRIED'; job: AdminQueueFailedJob }
  | { kind: 'QUEUE_NOT_FOUND' }
  | { kind: 'JOB_NOT_FOUND' }
  | { kind: 'NOT_FAILED' };

export interface AdminFailedJobStore {
  readFailedJobs(
    queue: string,
    start: number,
    end: number,
  ): Promise<AdminFailedJobPage | null>;
  retryFailedJob(
    queue: string,
    jobId: string,
  ): Promise<AdminFailedJobRetryOutcome>;
}
