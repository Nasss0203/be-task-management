import { PageShareNotifier } from './page-share-notifier.service';

describe('PageShareNotifier', () => {
  function setup(createNotification = jest.fn().mockResolvedValue({})) {
    const pages = {
      findById: jest.fn().mockResolvedValue({
        getWorkspaceId: () => 'ws-1',
        getTitle: () => 'Roadmap',
      }),
    };
    const notifier = new PageShareNotifier(
      { createNotification } as never,
      pages as never,
    );
    return { notifier, createNotification };
  }

  it('tells the person a page was shared with them and links to it', async () => {
    const { notifier, createNotification } = setup();

    await notifier.notifyShared({
      pageId: 'page-1',
      receiverId: 'guest',
      actorId: 'owner',
      accessLevel: 'EDITOR' as never,
    });

    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        receiverId: 'guest',
        actorId: 'owner',
        sourceId: 'page-1',
        workspaceId: 'ws-1',
        type: 'page.share.added',
        message: 'You can now open Roadmap.',
        actionUrl: '/page/page-1',
      }),
    );
  });

  it('tells the person their access was removed', async () => {
    const { notifier, createNotification } = setup();

    await notifier.notifyRemoved({
      pageId: 'page-1',
      receiverId: 'guest',
      actorId: 'owner',
    });

    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'page.share.removed',
        message: 'You can no longer open Roadmap.',
        actionUrl: null,
      }),
    );
  });

  it('does not notify someone about their own action', async () => {
    const { notifier, createNotification } = setup();

    await notifier.notifyRemoved({
      pageId: 'page-1',
      receiverId: 'guest',
      actorId: 'guest',
    });

    expect(createNotification).not.toHaveBeenCalled();
  });

  it('does not fail the request when the notification cannot be saved', async () => {
    const { notifier } = setup(jest.fn().mockRejectedValue(new Error('down')));
    jest.spyOn(notifier['logger'], 'error').mockImplementation(() => undefined);

    await expect(
      notifier.notifyRemoved({
        pageId: 'page-1',
        receiverId: 'guest',
        actorId: 'owner',
      }),
    ).resolves.toBeUndefined();
  });
});
