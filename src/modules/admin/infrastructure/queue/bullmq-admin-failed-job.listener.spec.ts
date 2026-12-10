import type { Queue } from 'bullmq';

const instances: Array<{
  name: string;
  opts: unknown;
  handlers: Map<string, (...args: unknown[]) => void>;
  close: jest.Mock;
}> = [];

jest.mock('bullmq', () => ({
  QueueEvents: jest.fn().mockImplementation((name: string, opts: unknown) => {
    const handlers = new Map<string, (...args: unknown[]) => void>();
    const instance = {
      name,
      opts,
      handlers,
      close: jest.fn().mockResolvedValue(undefined),
      on: (event: string, handler: (...args: unknown[]) => void) =>
        handlers.set(event, handler),
    };
    instances.push(instance);
    return instance;
  }),
}));

jest.mock('@nestjs/bullmq', () => ({
  InjectQueue: () => () => undefined,
}));

import { BullMqAdminFailedJobListener } from './bullmq-admin-failed-job.listener';

const NAMES = [
  'billing-subscription-expiry',
  'google-calendar-sync',
  'slack-delivery',
  'slack-unfurl',
  'template-thumbnail',
  'workspace-export',
];
const connection = { host: 'redis', port: 6379 };

function createListener() {
  const notify = jest.fn();
  const [a, b, c, d, e, f] = NAMES.map(
    (name) => ({ name, opts: { connection, prefix: 'bull' } }) as Queue,
  );
  const listener = new BullMqAdminFailedJobListener(a, b, c, d, e, f, {
    notify,
  });
  return { listener, notify };
}

describe('BullMqAdminFailedJobListener', () => {
  beforeEach(() => {
    instances.length = 0;
  });

  it('listens to every monitored queue with its own connection settings', () => {
    const { listener } = createListener();

    listener.onModuleInit();

    expect(instances.map((instance) => instance.name)).toEqual(NAMES);
    expect(instances[0].opts).toEqual({ connection, prefix: 'bull' });
  });

  it('notifies the admin jobs screen when a job fails', () => {
    const { listener, notify } = createListener();
    listener.onModuleInit();

    instances[2].handlers.get('failed')?.({ jobId: '42', failedReason: 'x' });

    expect(notify).toHaveBeenCalledWith('jobs');
  });

  it('closes every listener when the module is destroyed', async () => {
    const { listener } = createListener();
    listener.onModuleInit();

    await listener.onModuleDestroy();

    expect(
      instances.every((instance) => instance.close.mock.calls.length === 1),
    ).toBe(true);
  });
});
