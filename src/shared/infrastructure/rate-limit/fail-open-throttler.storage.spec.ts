import { Logger } from '@nestjs/common';

import { FailOpenThrottlerStorage } from './fail-open-throttler.storage';

describe('FailOpenThrottlerStorage', () => {
  const hit = (storage: FailOpenThrottlerStorage) =>
    storage.increment('key', 60_000, 5, 60_000, 'default');

  afterEach(() => jest.restoreAllMocks());

  it('allows requests and warns once while Redis is unreachable', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const storage = new FailOpenThrottlerStorage({
      host: '127.0.0.1',
      port: 1,
    });

    try {
      for (let attempt = 0; attempt < 7; attempt += 1) {
        await expect(hit(storage)).resolves.toMatchObject({ isBlocked: false });
      }
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      storage.onModuleDestroy();
    }
  });

  it('limits again once Redis recovers', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const storage = new FailOpenThrottlerStorage({
      host: '127.0.0.1',
      port: 1,
    });

    try {
      await hit(storage);
      jest.spyOn(storage.redis, 'call').mockResolvedValue([6, 1_000, 1, 2_000]);

      await expect(hit(storage)).resolves.toEqual({
        totalHits: 6,
        timeToExpire: 1,
        isBlocked: true,
        timeToBlockExpire: 2,
      });
      expect(log).toHaveBeenCalledTimes(1);
    } finally {
      storage.onModuleDestroy();
    }
  });
});
