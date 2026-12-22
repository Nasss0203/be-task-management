import type { CreatePageBlocksFromSnapshotInput } from 'src/modules/content/application/ports/content-page-provisioning.port';
import { PagePreset } from 'src/modules/content/domain/enums/page-preset.enum';
import { ApplyPagePresetCommand } from './apply-page-preset.command';
import { ApplyPagePresetHandler } from './apply-page-preset.handler';

describe('ApplyPagePresetHandler', () => {
  const context = {};
  const existingBlock = { markAsDeleted: jest.fn() };
  const pageBlockRepo = {
    lockPageOrder: jest.fn(),
    findByPageId: jest.fn().mockResolvedValue([existingBlock]),
    saveMany: jest.fn().mockResolvedValue([]),
  };
  const pageProvisioning = {
    createBlocksFromSnapshot: jest
      .fn<Promise<void>, [CreatePageBlocksFromSnapshotInput, unknown]>()
      .mockResolvedValue(undefined),
  };
  const uow = {
    runInTransaction: jest.fn((work: (ctx: unknown) => Promise<void>) =>
      work(context),
    ),
  };

  const pageRepo = {
    findById: jest
      .fn()
      .mockResolvedValue({ getWorkspaceId: () => 'workspace-1' }),
  };
  const realtime = { publish: jest.fn() };

  const handler = new ApplyPagePresetHandler(
    pageBlockRepo as never,
    pageProvisioning as never,
    uow as never,
    { record: jest.fn(() => Promise.resolve()) } as never,
    pageRepo as never,
    realtime as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('replaces existing blocks with the preset blocks', async () => {
    await handler.execute(
      new ApplyPagePresetCommand('page-1', PagePreset.TODO_LIST, 'user-1'),
    );

    expect(existingBlock.markAsDeleted).toHaveBeenCalledWith('user-1');
    expect(pageBlockRepo.saveMany).toHaveBeenCalledWith(
      [existingBlock],
      context,
    );
    const [input] = pageProvisioning.createBlocksFromSnapshot.mock.calls[0];
    expect(input.pageId).toBe('page-1');
    expect(input.blocks.length).toBeGreaterThan(0);
    expect(realtime.publish).toHaveBeenCalledWith('workspace:workspace-1', {
      type: 'page.tree-changed',
      payload: {},
    });
  });

  it('rejects a missing page without touching blocks or telling the workspace', async () => {
    pageRepo.findById.mockResolvedValueOnce(null);

    await expect(
      handler.execute(
        new ApplyPagePresetCommand('page-1', PagePreset.TODO_LIST, 'user-1'),
      ),
    ).rejects.toThrow('Page not found');

    expect(pageBlockRepo.saveMany).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('passes the preset database along with the blocks', async () => {
    await handler.execute(
      new ApplyPagePresetCommand('page-1', PagePreset.TASKS, 'user-1'),
    );

    const [input, usedContext] =
      pageProvisioning.createBlocksFromSnapshot.mock.calls[0];
    expect(usedContext).toBe(context);
    expect(input.database?.name).toBe('Tasks');
  });

  it('only clears blocks for the empty preset', async () => {
    await handler.execute(
      new ApplyPagePresetCommand('page-1', PagePreset.EMPTY, 'user-1'),
    );

    expect(existingBlock.markAsDeleted).toHaveBeenCalled();
    const [input] = pageProvisioning.createBlocksFromSnapshot.mock.calls[0];
    expect(input.blocks).toEqual([]);
  });
});
