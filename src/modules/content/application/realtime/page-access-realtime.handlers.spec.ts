import { PageShare } from 'src/modules/content/domain/entities/page-share.entity';
import { ResourceAccessLevel } from 'src/modules/content/domain/constants/resource-access-level.constant';

import { AddPageFavoriteCommand } from '../commands/page-favorite/add-page-favorite/add-page-favorite.command';
import { AddPageFavoriteHandler } from '../commands/page-favorite/add-page-favorite/add-page-favorite.handler';
import { RemovePageFavoriteCommand } from '../commands/page-favorite/remove-page-favorite/remove-page-favorite.command';
import { RemovePageFavoriteHandler } from '../commands/page-favorite/remove-page-favorite/remove-page-favorite.handler';
import { RemovePageShareCommand } from '../commands/page-share/remove-page-share/remove-page-share.command';
import { RemovePageShareHandler } from '../commands/page-share/remove-page-share/remove-page-share.handler';

const uow = {
  runInTransaction: (work: (tx: unknown) => unknown) => work('tx'),
};

describe('page access realtime', () => {
  const realtime = { publish: jest.fn(), evict: jest.fn() };

  beforeEach(() => jest.clearAllMocks());

  describe('removing a share', () => {
    const share = PageShare.create({
      pageId: 'page-1',
      userId: 'user-b',
      accessLevel: ResourceAccessLevel.VIEWER,
      createdBy: 'owner',
    });
    const shares = {
      findById: jest.fn(),
      deleteByPageAndUser: jest.fn(),
    };
    const authorize = jest.fn();
    const handler = new RemovePageShareHandler(
      shares as never,
      uow as never,
      { authorize } as never,
      realtime as never,
      { notifyRemoved: jest.fn() } as never,
    );

    it('announces the change and evicts the user from the page rooms', async () => {
      shares.findById.mockResolvedValue(share);
      authorize.mockResolvedValue(true);

      await handler.execute(new RemovePageShareCommand('owner', share.getId()));

      const changed = {
        type: 'page.access-changed',
        payload: { pageId: 'page-1' },
      };
      expect(realtime.publish.mock.calls).toEqual([
        ['page:page-1', changed],
        ['user:user-b', changed],
      ]);
      expect(realtime.evict.mock.calls).toEqual([
        ['user-b', 'page:page-1'],
        ['user-b', 'presence:page-1'],
      ]);
    });

    it('evicts nobody when the remover lacks permission', async () => {
      shares.findById.mockResolvedValue(share);
      authorize.mockResolvedValue(false);

      await expect(
        handler.execute(new RemovePageShareCommand('owner', share.getId())),
      ).rejects.toThrow('You do not have permission to remove this page share');
      expect(shares.deleteByPageAndUser).not.toHaveBeenCalled();
      expect(realtime.evict).not.toHaveBeenCalled();
      expect(realtime.publish).not.toHaveBeenCalled();
    });
  });

  describe('favorites', () => {
    const favorites = {
      exists: jest.fn(),
      save: jest.fn(),
      deleteByUserAndPage: jest.fn(),
    };
    const tree = { type: 'page.tree-changed', payload: {} };

    it('tells the other tabs of the user when a favorite is added', async () => {
      favorites.exists.mockResolvedValue(false);
      const handler = new AddPageFavoriteHandler(
        { findById: jest.fn().mockResolvedValue({}) } as never,
        favorites as never,
        uow as never,
        { authorize: jest.fn().mockResolvedValue(true) } as never,
        realtime as never,
      );

      await handler.execute(new AddPageFavoriteCommand('user-a', 'page-1'));

      expect(realtime.publish).toHaveBeenCalledWith('user:user-a', tree);
    });

    it('publishes nothing for a favorite that already exists', async () => {
      favorites.exists.mockResolvedValue(true);
      const handler = new AddPageFavoriteHandler(
        { findById: jest.fn().mockResolvedValue({}) } as never,
        favorites as never,
        uow as never,
        { authorize: jest.fn().mockResolvedValue(true) } as never,
        realtime as never,
      );

      await handler.execute(new AddPageFavoriteCommand('user-a', 'page-1'));

      expect(realtime.publish).not.toHaveBeenCalled();
    });

    it('tells the other tabs of the user when a favorite is removed', async () => {
      const handler = new RemovePageFavoriteHandler(
        favorites as never,
        uow as never,
        realtime as never,
      );

      await handler.execute(new RemovePageFavoriteCommand('user-a', 'page-1'));

      expect(realtime.publish).toHaveBeenCalledWith('user:user-a', tree);
    });
  });
});
