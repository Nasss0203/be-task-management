export const ADMIN_QUEUE_FAILED_REASON_LENGTH = 200;
export const ADMIN_QUEUE_RECENT_FAILURES = 10;

export interface AdminQueueJobCounts {
  waiting: number;
  active: number;
  delayed: number;
  prioritized: number;
  waitingChildren: number;
  completed: number;
  failed: number;
}

export interface AdminQueueFailedJob {
  id: string | null;
  name: string;
  attemptsMade: number;
  failedAt: Date | null;
  failedReason: string | null;
}

export interface AdminQueueSnapshot {
  name: string;
  paused: boolean;
  schedulers: number;
  counts: AdminQueueJobCounts;
  recentFailures: AdminQueueFailedJob[];
}

export interface AdminQueueReader {
  readQueues(): Promise<AdminQueueSnapshot[]>;
}
