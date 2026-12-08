import { NotFoundException } from '@nestjs/common';
import { Page } from 'src/modules/content/domain/aggregates/page/page.aggregate';
import { DeletePageCommand } from './delete-page/delete-page.command';
import { DeletePageHandler } from './delete-page/delete-page.handler';
import { RestorePageCommand } from './restore-page/restore-page.command';
import { RestorePageHandler } from './restore-page/restore-page.handler';
import { UpdatePageCommand } from './update-page/update-page.command';
import { UpdatePageHandler } from './update-page/update-page.handler';

const TREE_CHANGED = { type: 'page.tree-changed', payload: {} };

const page = () =>
  Page.restore({
    id: 'page',
    workspaceId: 'workspace',
    title: 'Roadmap',
    slug: null,
    icon: null,
    coverUrl: null,
    teamspaceId: null,
    parentPageId: null,
    createdBy: 'owner',
    createdAt: new Date('2026-12-08T00:00:00Z'),
    updatedAt: new Date('2026-12-08T00:00:00Z'),
    deletedAt: null,
    deletedBy: null,
    lockedAt: null,
    lockedBy: null,
  });

describe('page tree realtime events', () => {
  const manager = {};
  const uow = {
    runInTransaction: (work: (context: unknown) => unknown) => work(manager),
  };
  const activity = { record: jest.fn().mockResolvedValue(undefined) };
  let realtime: { publish: jest.Mock };
  let pageRepo: Record<string, jest.Mock>;

  beforeEach(() => {
    realtime = { publish: jest.fn() };
    pageRepo = {
      findById: jest.fn().mockResolvedValue(page()),
      findDeletedById: jest.fn().mockResolvedValue(page()),
      lockWorkspaceHierarchy: jest.fn().mockResolvedValue(undefined),
      save: jest.fn((saved: Page) => Promise.resolve(saved)),
      softDeleteHierarchy: jest.fn().mockResolvedValue(undefined),
      restoreHierarchy: jest.fn().mockResolvedValue(undefined),
    };
  });

  it('tells the workspace after renaming a page, not when the page is gone', async () => {
    const handler = new UpdatePageHandler(
      pageRepo as never,
      uow as never,
      activity as never,
      realtime as never,
    );

    await handler.execute(
      new UpdatePageCommand('page', { title: 'Renamed' }, 'actor'),
    );
    expect(realtime.publish).toHaveBeenCalledWith(
      'workspace:workspace',
      TREE_CHANGED,
    );

    realtime.publish.mockClear();
    pageRepo.findById.mockResolvedValue(null);
    await expect(
      handler.execute(
        new UpdatePageCommand('page', { title: 'Renamed' }, 'actor'),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('tells the workspace after moving a page to trash, not for another workspace', async () => {
    const handler = new DeletePageHandler(
      pageRepo as never,
      uow as never,
      activity as never,
      realtime as never,
    );

    await handler.execute(new DeletePageCommand('workspace', 'page', 'actor'));
    expect(realtime.publish).toHaveBeenCalledWith(
      'workspace:workspace',
      TREE_CHANGED,
    );

    realtime.publish.mockClear();
    await expect(
      handler.execute(new DeletePageCommand('other', 'page', 'actor')),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('tells the workspace after restoring a page', async () => {
    const handler = new RestorePageHandler(
      pageRepo as never,
      uow as never,
      activity as never,
      { authorize: jest.fn().mockResolvedValue(true) } as never,
      realtime as never,
    );

    await handler.execute(new RestorePageCommand('workspace', 'page', 'actor'));

    expect(pageRepo.restoreHierarchy).toHaveBeenCalledWith('page', manager);
    expect(realtime.publish).toHaveBeenCalledWith(
      'workspace:workspace',
      TREE_CHANGED,
    );
  });
});
