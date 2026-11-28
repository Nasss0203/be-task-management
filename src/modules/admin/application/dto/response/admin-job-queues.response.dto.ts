import type { AdminQueueSnapshot } from '../../ports/admin-queue-reader.port';

export class AdminJobQueuesResponseDto {
  checkedAt: Date;
  queues: AdminQueueSnapshot[];
}
