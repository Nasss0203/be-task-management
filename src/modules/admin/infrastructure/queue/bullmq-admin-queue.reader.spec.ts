import type { Job, Queue } from 'bullmq';

jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => undefined,
}));

import { BullMqAdminQueueReader } from './bullmq-admin-queue.reader';

function fakeQueue(name: string, failed: Array<Partial<Job> | undefined> = []) {
  return {
    name,
    getJobCounts: jest.fn().mockResolvedValue({
      waiting: 1,
      active: 2,
      delayed: 3,
      prioritized: 0,
      'waiting-children': 4,
      completed: 5,
    }),
    isPaused: jest.fn().mockResolvedValue(name === 'slack-unfurl'),
    getJobSchedulersCount: jest.fn().mockResolvedValue(1),
    getFailed: jest.fn().mockResolvedValue(failed),
  };
}

function createReader(queues: ReturnType<typeof fakeQueue>[]) {
  const [a, b, c, d, e, f] = queues as unknown as Queue[];
  return new BullMqAdminQueueReader(a, b, c, d, e, f);
}

const NAMES = [
  'billing-subscription-expiry',
  'google-calendar-sync',
  'slack-delivery',
  'slack-unfurl',
  'template-thumbnail',
  'workspace-export',
];

describe('BullMqAdminQueueReader.readQueues', () => {
  it('reads every queue in order and fills missing counts with zero', async () => {
    const queues = NAMES.map((name) => fakeQueue(name));

    const result = await createReader(queues).readQueues();

    expect(result.map((queue) => queue.name)).toEqual(NAMES);
    expect(result[0].counts).toEqual({
      waiting: 1,
      active: 2,
      delayed: 3,
      prioritized: 0,
      waitingChildren: 4,
      completed: 5,
      failed: 0,
    });
    expect(result[3].paused).toBe(true);
    expect(result[0].schedulers).toBe(1);
    queues.forEach((queue) =>
      expect(queue.getFailed).toHaveBeenCalledWith(0, 9),
    );
  });

  it('keeps only safe fields of failed jobs and cuts long reasons', async () => {
    const failedJob = {
      id: '42',
      name: 'deliver-slack-notification',
      attemptsMade: 5,
      finishedOn: Date.parse('2026-11-27T08:00:00.000Z'),
      failedReason: 'x'.repeat(500),
      data: { notification: { title: 'Private page title' } },
      stacktrace: ['at secret'],
    } as unknown as Job;
    const queues = NAMES.map((name) =>
      fakeQueue(name, name === 'slack-delivery' ? [failedJob, undefined] : []),
    );

    const result = await createReader(queues).readQueues();

    expect(result[2].recentFailures).toEqual([
      {
        id: '42',
        name: 'deliver-slack-notification',
        attemptsMade: 5,
        failedAt: new Date('2026-11-27T08:00:00.000Z'),
        failedReason: 'x'.repeat(200),
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('Private page title');
  });

  it('returns null reason and time when the job has none', async () => {
    const queues = NAMES.map((name) =>
      fakeQueue(name, [{ name: 'run', attemptsMade: 1 } as Job]),
    );

    const result = await createReader(queues).readQueues();

    expect(result[0].recentFailures[0]).toEqual({
      id: null,
      name: 'run',
      attemptsMade: 1,
      failedAt: null,
      failedReason: null,
    });
  });
});
