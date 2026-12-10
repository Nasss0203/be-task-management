import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import type { AdminFailedJobStore } from '../../ports/admin-failed-job-store.port';
import { ListAdminFailedJobsHandler } from '../../queries/list-admin-failed-jobs/list-admin-failed-jobs.handler';
import { ListAdminFailedJobsQuery } from '../../queries/list-admin-failed-jobs/list-admin-failed-jobs.query';
import { RetryAdminFailedJobCommand } from './retry-admin-failed-job.command';
import { RetryAdminFailedJobHandler } from './retry-admin-failed-job.handler';

const failedJob = {
  id: '42',
  name: 'deliver',
  attemptsMade: 3,
  failedAt: new Date('2026-11-28T09:00:00Z'),
  failedReason: 'boom',
};

function setup() {
  const readFailedJobs = jest.fn();
  const retryFailedJob = jest.fn();
  const record = jest.fn().mockResolvedValue(undefined);
  const notify = jest.fn();
  const store: AdminFailedJobStore = { readFailedJobs, retryFailedJob };
  return {
    readFailedJobs,
    retryFailedJob,
    record,
    notify,
    list: new ListAdminFailedJobsHandler(store),
    retry: new RetryAdminFailedJobHandler(store, { record }, { notify }),
  };
}

const command = new RetryAdminFailedJobCommand(
  'admin-1',
  'slack-delivery',
  '42',
  {
    ipAddress: '127.0.0.1',
    userAgent: 'jest',
  },
);

describe('ListAdminFailedJobsHandler', () => {
  it('turns page and limit into a zero-based range', async () => {
    const { list, readFailedJobs } = setup();
    readFailedJobs.mockResolvedValue({ total: 25, jobs: [failedJob] });

    const result = await list.execute(
      new ListAdminFailedJobsQuery('slack-delivery', 2, 20),
    );

    expect(readFailedJobs).toHaveBeenCalledWith('slack-delivery', 20, 39);
    expect(result).toEqual({
      queue: 'slack-delivery',
      items: [failedJob],
      total: 25,
      page: 2,
      limit: 20,
      totalPages: 2,
    });
  });

  it('returns 404 for an unknown queue', async () => {
    const { list, readFailedJobs } = setup();
    readFailedJobs.mockResolvedValue(null);

    await expect(
      list.execute(new ListAdminFailedJobsQuery('other', 1, 20)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns 503 when Redis does not answer in time', async () => {
    jest.useFakeTimers();
    const { list, readFailedJobs } = setup();
    readFailedJobs.mockReturnValue(new Promise(() => undefined));

    const pending = list.execute(
      new ListAdminFailedJobsQuery('slack-delivery', 1, 20),
    );
    jest.advanceTimersByTime(3000);

    await expect(pending).rejects.toBeInstanceOf(ServiceUnavailableException);
    jest.useRealTimers();
  });
});

describe('RetryAdminFailedJobHandler', () => {
  it('records JOB_RETRIED after a successful retry', async () => {
    const { retry, retryFailedJob, record, notify } = setup();
    retryFailedJob.mockResolvedValue({ kind: 'RETRIED', job: failedJob });

    const result = await retry.execute(command);

    expect(retryFailedJob).toHaveBeenCalledWith('slack-delivery', '42');
    expect(record).toHaveBeenCalledWith({
      actor: { userId: 'admin-1', ipAddress: '127.0.0.1', userAgent: 'jest' },
      action: 'JOB_RETRIED',
      targetType: 'JOB',
      targetId: null,
      changes: {
        queue: 'slack-delivery',
        jobId: '42',
        jobName: 'deliver',
        attemptsMade: 3,
      },
    });
    expect(result).toEqual(
      expect.objectContaining({ jobId: '42', jobName: 'deliver' }),
    );
    expect(notify).toHaveBeenCalledWith('jobs');
  });

  it.each([
    ['QUEUE_NOT_FOUND', NotFoundException],
    ['JOB_NOT_FOUND', NotFoundException],
    ['NOT_FAILED', ConflictException],
  ])('maps %s without recording an action', async (kind, error) => {
    const { retry, retryFailedJob, record, notify } = setup();
    retryFailedJob.mockResolvedValue({ kind });

    await expect(retry.execute(command)).rejects.toBeInstanceOf(error);
    expect(record).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});
