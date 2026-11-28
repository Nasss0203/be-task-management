import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminJobQueuesResponseDto } from '../../dto/response/admin-job-queues.response.dto';
import type { AdminQueueReader } from '../../ports/admin-queue-reader.port';

export const ADMIN_QUEUE_READ_TIMEOUT_MS = 3000;

@Injectable()
export class GetAdminJobQueuesHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.QueueReader)
    private readonly queueReader: AdminQueueReader,
  ) {}

  async execute(): Promise<AdminJobQueuesResponseDto> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Queue read timed out')),
        ADMIN_QUEUE_READ_TIMEOUT_MS,
      );
    });

    try {
      const queues = await Promise.race([
        this.queueReader.readQueues(),
        timeout,
      ]);

      return { checkedAt: new Date(), queues };
    } catch {
      throw new ServiceUnavailableException(
        'Job queues are unavailable. Check the Redis connection.',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
