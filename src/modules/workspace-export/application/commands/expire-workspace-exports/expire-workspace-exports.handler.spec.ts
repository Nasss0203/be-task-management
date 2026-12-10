import type { WorkspaceExport } from '../../../domain/workspace-export';
import { ExpireWorkspaceExportsCommand } from './expire-workspace-exports.command';
import { ExpireWorkspaceExportsHandler } from './expire-workspace-exports.handler';

const WORKSPACE_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const OWNER_ID = 'bbbbbbbb-0000-4000-8000-000000000001';

function record(overrides: Partial<WorkspaceExport> = {}): WorkspaceExport {
  return {
    id: 'e1',
    workspaceId: WORKSPACE_ID,
    requestedBy: OWNER_ID,
    status: 'SUCCEEDED',
    fileKey: `exports/${WORKSPACE_ID}/e1.zip`,
    fileSize: 10,
    pageCount: 1,
    databaseCount: 0,
    attachmentCount: 0,
    skippedCount: 0,
    errorMessage: null,
    createdAt: new Date('2026-11-28T10:00:00.000Z'),
    startedAt: null,
    finishedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    ...overrides,
  };
}

const realtime = { publish: jest.fn(), evict: jest.fn() };

beforeEach(() => realtime.publish.mockClear());

describe('ExpireWorkspaceExportsHandler', () => {
  it('deletes expired objects, marks them EXPIRED and stops stale exports', async () => {
    const now = new Date('2026-11-28T03:00:00.000Z');
    const exports = {
      findExpired: jest.fn().mockResolvedValue([record({ id: 'old' })]),
      markExpired: jest.fn(),
      failStale: jest.fn().mockResolvedValue(1),
    };
    const files = { delete: jest.fn() };

    const result = await new ExpireWorkspaceExportsHandler(
      exports as never,
      files as never,
      realtime as never,
    ).execute(new ExpireWorkspaceExportsCommand(now));

    expect(files.delete).toHaveBeenCalledWith(`exports/${WORKSPACE_ID}/e1.zip`);
    expect(exports.markExpired).toHaveBeenCalledWith('old');
    expect(exports.failStale).toHaveBeenCalledWith(
      new Date('2026-11-27T21:00:00.000Z'),
      'Export took too long and was stopped.',
    );
    expect(result).toEqual({ expired: 1, failed: 1 });
    expect(realtime.publish).toHaveBeenCalledWith(`user:${OWNER_ID}`, {
      type: 'workspace-export.changed',
      payload: { exportId: 'old', workspaceId: WORKSPACE_ID },
    });
  });

  it('leaves the row SUCCEEDED when deleting the object fails, so the next run retries', async () => {
    const exports = {
      findExpired: jest.fn().mockResolvedValue([record()]),
      markExpired: jest.fn(),
      failStale: jest.fn(),
    };
    const files = { delete: jest.fn().mockRejectedValue(new Error('R2 down')) };

    await expect(
      new ExpireWorkspaceExportsHandler(
        exports as never,
        files as never,
        realtime as never,
      ).execute(new ExpireWorkspaceExportsCommand()),
    ).rejects.toThrow('R2 down');
    expect(exports.markExpired).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalled();
  });
});
