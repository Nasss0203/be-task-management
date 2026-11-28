import type { AdminQueueFailedJob } from '../../ports/admin-queue-reader.port';

export class AdminFailedJobListResponseDto {
  queue: string;
  items: AdminQueueFailedJob[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export class AdminRetriedJobResponseDto {
  queue: string;
  jobId: string;
  jobName: string;
  retriedAt: Date;
}
