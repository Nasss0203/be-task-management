import { ListWorkspaceExportsHandler } from './list-workspace-exports.handler';
import { ListWorkspaceExportsQuery } from './list-workspace-exports.query';

describe('ListWorkspaceExportsHandler', () => {
  it('lists the 10 latest exports of the caller as DTOs', async () => {
    const createdAt = new Date('2026-11-28T10:00:00.000Z');
    const exports = {
      listRecent: jest.fn().mockResolvedValue([
        {
          id: 'e1',
          workspaceId: 'w1',
          requestedBy: 'u1',
          status: 'SUCCEEDED',
          fileKey: 'exports/w1/e1.zip',
          fileSize: 10,
          pageCount: 2,
          databaseCount: 1,
          attachmentCount: 0,
          skippedCount: 0,
          errorMessage: null,
          createdAt,
          startedAt: null,
          finishedAt: null,
          expiresAt: null,
        },
      ]),
    };

    const result = await new ListWorkspaceExportsHandler(
      exports as never,
    ).execute(new ListWorkspaceExportsQuery('w1', 'u1'));

    expect(exports.listRecent).toHaveBeenCalledWith('w1', 'u1', 10);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'e1',
      status: 'SUCCEEDED',
      pageCount: 2,
    });
    expect(result[0]).not.toHaveProperty('fileKey');
  });
});
