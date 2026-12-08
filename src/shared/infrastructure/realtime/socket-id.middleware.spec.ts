import type { Request, Response } from 'express';

import { currentSocketId, SocketIdMiddleware } from './socket-id.middleware';

describe('SocketIdMiddleware', () => {
  const middleware = new SocketIdMiddleware();

  const seenSocketId = (header: string | string[] | undefined) =>
    new Promise<string | undefined>((resolve) => {
      const request = {
        headers: { 'x-socket-id': header },
      } as unknown as Request;
      middleware.use(request, {} as Response, () => {
        setImmediate(() => resolve(currentSocketId()));
      });
    });

  it('keeps the socket id for the rest of the request', async () => {
    await expect(seenSocketId('AbC_12-xyz')).resolves.toBe('AbC_12-xyz');
  });

  it.each([
    ['missing', undefined],
    ['with illegal characters', 'abc def'],
    ['too long', 'a'.repeat(65)],
    ['repeated', ['a', 'b']],
  ])('ignores a header that is %s', async (_label, header) => {
    await expect(seenSocketId(header)).resolves.toBeUndefined();
  });

  it('has no socket id outside a request', () => {
    expect(currentSocketId()).toBeUndefined();
  });
});
