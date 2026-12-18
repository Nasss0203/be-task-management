import { ConflictException, NotFoundException } from '@nestjs/common';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { PermanentlyDeleteWorkspaceCommand } from './permanently-delete-workspace.command';
import { PermanentlyDeleteWorkspaceHandler } from './permanently-delete-workspace.handler';

describe('PermanentlyDeleteWorkspaceHandler', () => {
  const context = { transaction: true };
  const calls: string[] = [];
  const purger = {
    lockWorkspace: jest.fn(),
    findBlocker: jest.fn(),
    purge: jest.fn(),
  };
  const uow = {
    runInTransaction: jest.fn(
      async (work: (ctx: unknown) => Promise<unknown>) => {
        const result = await work(context);
        calls.push('commit');
        return result;
      },
    ),
  };
  const storage = { delete: jest.fn() };
  const realtime = { publish: jest.fn() };
  const handler = new PermanentlyDeleteWorkspaceHandler(
    purger as never,
    uow as never,
    storage as never,
    realtime as never,
  );
  const command = new PermanentlyDeleteWorkspaceCommand('owner-1', 'ws-1');

  beforeEach(() => {
    jest.clearAllMocks();
    calls.length = 0;
    purger.lockWorkspace.mockResolvedValue({ isDeleted: true });
    purger.findBlocker.mockResolvedValue(null);
    purger.purge.mockImplementation(() => {
      calls.push('purge');
      return Promise.resolve({
        memberIds: ['owner-1', 'member-1'],
        storageKeys: ['attachments/a.pdf', 'exports/ws-1/e1.zip'],
      });
    });
    storage.delete.mockImplementation((key: string) => {
      calls.push(`delete ${key}`);
      return Promise.resolve();
    });
  });

  it('purges inside the transaction and deletes stored files after commit', async () => {
    await handler.execute(command);

    expect(purger.lockWorkspace).toHaveBeenCalledWith('ws-1', context);
    expect(purger.purge).toHaveBeenCalledWith('ws-1', context);
    expect(calls).toEqual([
      'purge',
      'commit',
      'delete attachments/a.pdf',
      'delete exports/ws-1/e1.zip',
    ]);
    expect(realtime.publish).toHaveBeenCalledWith('user:member-1', {
      type: 'workspace.changed',
      payload: { workspaceId: 'ws-1' },
    });
  });

  it('returns 404 for an unknown workspace', async () => {
    purger.lockWorkspace.mockResolvedValue(null);

    await expect(handler.execute(command)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(purger.purge).not.toHaveBeenCalled();
  });

  it('refuses a workspace that is not in the trash', async () => {
    purger.lockWorkspace.mockResolvedValue({ isDeleted: false });

    await expect(handler.execute(command)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(purger.purge).not.toHaveBeenCalled();
  });

  it.each([
    ['PAID_PLAN_ACTIVE', ErrorCode.WORKSPACE_PURGE_PAID_PLAN_ACTIVE],
    ['MARKETPLACE_TEMPLATE', ErrorCode.WORKSPACE_PURGE_MARKETPLACE_TEMPLATE],
  ])('refuses when blocked by %s', async (blocker, code) => {
    purger.findBlocker.mockResolvedValue(blocker);

    const error = await handler.execute(command).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ code });
    expect(purger.purge).not.toHaveBeenCalled();
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it('keeps going when a stored file cannot be deleted', async () => {
    storage.delete.mockRejectedValueOnce(new Error('S3 down'));

    await expect(handler.execute(command)).resolves.toBeUndefined();
    expect(storage.delete).toHaveBeenCalledTimes(2);
  });
});
