import type { Job, Queue } from 'bullmq';

jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => undefined,
}));

import { BullMqAdminFailedJobStore } from './bullmq-admin-failed-job.store';

const NAMES = [
  'billing-subscription-expiry',
  'google-calendar-sync',
  'slack-delivery',
  'slack-unfurl',
  'template-thumbnail',
  'workspace-export',
];

function fakeJob(overrides: Partial<Job> = {}) {
  const isFailed = jest.fn().mockResolvedValue(true);
  const retry = jest.fn().mockResolvedValue(undefined);
  const job = {
    id: '42',
    name: 'deliver',
    attemptsMade: 3,
    finishedOn: Date.UTC(2026, 10, 28, 9, 0, 0),
    failedReason: 'x'.repeat(250),
    data: { token: 'secret' },
    isFailed,
    retry,
    ...overrides,
  };
  return { job, isFailed, retry };
}

function fakeQueue(name: string) {
  return {
    name,
    getFailedCount: jest.fn().mockResolvedValue(0),
    getFailed: jest.fn().mockResolvedValue([]),
    getJob: jest.fn().mockResolvedValue(undefined),
  };
}

function setup() {
  const queues = NAMES.map((name) => fakeQueue(name));
  const [a, b, c, d, e, f] = queues as unknown as Queue[];
  return { queues, store: new BullMqAdminFailedJobStore(a, b, c, d, e, f) };
}

describe('BullMqAdminFailedJobStore.readFailedJobs', () => {
  it('reads one page of the named queue without job data', async () => {
    const { queues, store } = setup();
    const slack = queues[2];
    const { job } = fakeJob();
    slack.getFailedCount.mockResolvedValue(25);
    slack.getFailed.mockResolvedValue([job, undefined]);

    const result = await store.readFailedJobs('slack-delivery', 20, 39);

    expect(slack.getFailed).toHaveBeenCalledWith(20, 39);
    expect(result?.total).toBe(25);
    expect(result?.jobs).toEqual([
      {
        id: '42',
        name: 'deliver',
        attemptsMade: 3,
        failedAt: new Date(Date.UTC(2026, 10, 28, 9, 0, 0)),
        failedReason: 'x'.repeat(200),
      },
    ]);
    expect(queues[0].getFailed).not.toHaveBeenCalled();
  });

  it('returns null for a queue that is not monitored', async () => {
    const { store } = setup();

    await expect(store.readFailedJobs('other', 0, 19)).resolves.toBeNull();
  });
});

describe('BullMqAdminFailedJobStore.retryFailedJob', () => {
  it('retries a failed job and returns its state before the retry', async () => {
    const { queues, store } = setup();
    const { job, retry } = fakeJob();
    queues[2].getJob.mockResolvedValue(job);

    const outcome = await store.retryFailedJob('slack-delivery', '42');

    expect(queues[2].getJob).toHaveBeenCalledWith('42');
    expect(retry).toHaveBeenCalledWith('failed');
    expect(outcome).toMatchObject({
      kind: 'RETRIED',
      job: { id: '42', attemptsMade: 3 },
    });
  });

  it('reports unknown queues and missing jobs', async () => {
    const { store } = setup();

    await expect(store.retryFailedJob('other', '1')).resolves.toEqual({
      kind: 'QUEUE_NOT_FOUND',
    });
    await expect(store.retryFailedJob('slack-delivery', '1')).resolves.toEqual({
      kind: 'JOB_NOT_FOUND',
    });
  });

  it('does not retry a job that is no longer failed', async () => {
    const { queues, store } = setup();
    const { job, isFailed, retry } = fakeJob();
    isFailed.mockResolvedValue(false);
    queues[2].getJob.mockResolvedValue(job);

    await expect(store.retryFailedJob('slack-delivery', '42')).resolves.toEqual(
      { kind: 'NOT_FAILED' },
    );
    expect(retry).not.toHaveBeenCalled();
  });

  it('treats a retry that loses the race to another admin as not failed', async () => {
    const { queues, store } = setup();
    const { job, isFailed, retry } = fakeJob();
    isFailed.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    retry.mockRejectedValue(new Error('Job 42 is not in the failed state.'));
    queues[2].getJob.mockResolvedValue(job);

    await expect(store.retryFailedJob('slack-delivery', '42')).resolves.toEqual(
      { kind: 'NOT_FAILED' },
    );
  });

  it('rethrows a retry error when the job is still failed', async () => {
    const { queues, store } = setup();
    const { job, retry } = fakeJob();
    retry.mockRejectedValue(new Error('Connection is closed.'));
    queues[2].getJob.mockResolvedValue(job);

    await expect(store.retryFailedJob('slack-delivery', '42')).rejects.toThrow(
      'Connection is closed.',
    );
  });
});
