import { NotFoundException } from '@nestjs/common';

import { Page } from 'src/modules/content/domain/aggregates/page/page.aggregate';

import { SetPageLockCommand } from './set-page-lock.command';
import { SetPageLockHandler } from './set-page-lock.handler';

const lockedAt = new Date('2026-11-27T10:00:00Z');

const page = (locked: { at: Date; by: string } | null) =>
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
    createdAt: lockedAt,
    updatedAt: lockedAt,
    deletedAt: null,
    deletedBy: null,
    lockedAt: locked?.at ?? null,
    lockedBy: locked?.by ?? null,
  });

describe('SetPageLockHandler', () => {
  const setup = (found: Page | null) => {
    const repo = {
      setLocked: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn().mockResolvedValue(found),
    };
    const realtime = { publish: jest.fn() };
    return {
      repo,
      realtime,
      handler: new SetPageLockHandler(repo as never, realtime as never),
    };
  };

  it('locks the page as the actor and returns who holds the lock', async () => {
    const { repo, realtime, handler } = setup(
      page({ at: lockedAt, by: 'first-locker' }),
    );

    await expect(
      handler.execute(new SetPageLockCommand('page', true, 'actor')),
    ).resolves.toEqual({
      isLocked: true,
      lockedAt,
      lockedBy: 'first-locker',
    });
    expect(repo.setLocked).toHaveBeenCalledWith('page', 'actor');
    expect(realtime.publish).toHaveBeenCalledWith('workspace:workspace', {
      type: 'page.tree-changed',
      payload: {},
    });
  });

  it('unlocks by clearing the lock owner', async () => {
    const { repo, handler } = setup(page(null));

    await expect(
      handler.execute(new SetPageLockCommand('page', false, 'actor')),
    ).resolves.toEqual({ isLocked: false, lockedAt: null, lockedBy: null });
    expect(repo.setLocked).toHaveBeenCalledWith('page', null);
  });

  it('fails when the page is gone', async () => {
    const { realtime, handler } = setup(null);

    await expect(
      handler.execute(new SetPageLockCommand('page', true, 'actor')),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(realtime.publish).not.toHaveBeenCalled();
  });
});
