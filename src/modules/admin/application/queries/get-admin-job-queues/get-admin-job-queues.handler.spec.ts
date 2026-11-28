import { ServiceUnavailableException } from '@nestjs/common';

import type {
  AdminQueueReader,
  AdminQueueSnapshot,
} from '../../ports/admin-queue-reader.port';
import {
  ADMIN_QUEUE_READ_TIMEOUT_MS,
  GetAdminJobQueuesHandler,
} from './get-admin-job-queues.handler';

const snapshot: AdminQueueSnapshot = {
  name: 'slack-delivery',
  paused: false,
  schedulers: 0,
  counts: {
    waiting: 1,
    active: 0,
    delayed: 0,
    prioritized: 0,
    waitingChildren: 0,
    completed: 3,
    failed: 2,
  },
  recentFailures: [],
};

function createHandler(readQueues: AdminQueueReader['readQueues']) {
  return new GetAdminJobQueuesHandler({ readQueues });
}

describe('GetAdminJobQueuesHandler', () => {
  afterEach(() => jest.useRealTimers());

  it('returns the queue snapshots with the time they were read', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T10:00:00.000Z'));
    const handler = createHandler(() => Promise.resolve([snapshot]));

    await expect(handler.execute()).resolves.toEqual({
      checkedAt: new Date('2026-11-28T10:00:00.000Z'),
      queues: [snapshot],
    });
  });

  it('answers 503 when Redis rejects the read', async () => {
    const handler = createHandler(() =>
      Promise.reject(new Error('ECONNREFUSED')),
    );

    await expect(handler.execute()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('answers 503 instead of waiting when Redis never replies', async () => {
    jest.useFakeTimers();
    const handler = createHandler(() => new Promise(() => undefined));

    const result = handler.execute();
    jest.advanceTimersByTime(ADMIN_QUEUE_READ_TIMEOUT_MS);

    await expect(result).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
