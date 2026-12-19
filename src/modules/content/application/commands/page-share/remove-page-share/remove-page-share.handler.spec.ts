import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { RemovePageShareCommand } from './remove-page-share.command';
import { RemovePageShareHandler } from './remove-page-share.handler';

describe('RemovePageShareHandler', () => {
  const manager = {};
  const share = {
    getPageId: () => 'page-1',
    getUserId: () => 'guest-1',
  };

  function setup(allowed = false, found: unknown = share) {
    const repository = {
      findById: jest.fn().mockResolvedValue(found),
      deleteByPageAndUser: jest.fn().mockResolvedValue(undefined),
    };
    const unitOfWork = {
      runInTransaction: jest.fn((work: (context: unknown) => unknown) =>
        work(manager),
      ),
    };
    const authorization = { authorize: jest.fn().mockResolvedValue(allowed) };
    const realtime = { publish: jest.fn(), evict: jest.fn() };
    const notifier = { notifyRemoved: jest.fn() };
    const handler = new RemovePageShareHandler(
      repository as never,
      unitOfWork as never,
      authorization as never,
      realtime as never,
      notifier as never,
    );

    return { handler, repository, authorization, realtime, notifier };
  }

  it('lets the shared user leave without the manage permission', async () => {
    const { handler, repository, authorization, realtime } = setup(false);

    await handler.execute(new RemovePageShareCommand('guest-1', 'share-1'));

    expect(authorization.authorize).not.toHaveBeenCalled();
    expect(repository.deleteByPageAndUser).toHaveBeenCalledWith(
      'page-1',
      'guest-1',
      manager,
    );
    expect(realtime.evict).toHaveBeenCalledWith('guest-1', 'page:page-1');
  });

  it('lets a page manager remove someone else', async () => {
    const { handler, repository, authorization, notifier } = setup(true);

    await handler.execute(new RemovePageShareCommand('owner-1', 'share-1'));

    expect(notifier.notifyRemoved).toHaveBeenCalledWith({
      pageId: 'page-1',
      receiverId: 'guest-1',
      actorId: 'owner-1',
    });

    expect(authorization.authorize).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner-1',
        target: { type: 'page', id: 'page-1' },
      }),
    );
    expect(repository.deleteByPageAndUser).toHaveBeenCalled();
  });

  it('rejects another user without the manage permission', async () => {
    const { handler, repository, notifier } = setup(false);

    await expect(
      handler.execute(new RemovePageShareCommand('viewer-1', 'share-1')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.deleteByPageAndUser).not.toHaveBeenCalled();
    expect(notifier.notifyRemoved).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown share', async () => {
    const { handler } = setup(true, null);

    await expect(
      handler.execute(new RemovePageShareCommand('owner-1', 'missing')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
