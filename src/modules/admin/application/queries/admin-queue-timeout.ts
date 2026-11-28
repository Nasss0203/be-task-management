import { ServiceUnavailableException } from '@nestjs/common';

import { ADMIN_QUEUE_READ_TIMEOUT_MS } from './get-admin-job-queues/get-admin-job-queues.handler';

export async function withAdminQueueTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Queue call timed out')),
      ADMIN_QUEUE_READ_TIMEOUT_MS,
    );
  });

  try {
    return await Promise.race([work, timeout]);
  } catch {
    throw new ServiceUnavailableException(
      'Job queues are unavailable. Check the Redis connection.',
    );
  } finally {
    clearTimeout(timer);
  }
}
