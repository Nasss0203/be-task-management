import { ConflictException, NotFoundException } from '@nestjs/common';

import type { WorkspaceExport } from '../../../domain/workspace-export';
import { CreateWorkspaceExportDownloadUrlQuery } from './create-workspace-export-download-url.query';
import { CreateWorkspaceExportDownloadUrlHandler } from './create-workspace-export-download-url.handler';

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

describe('CreateWorkspaceExportDownloadUrlHandler', () => {
  function setup(found: WorkspaceExport | null) {
    const files = {
      createDownloadUrl: jest.fn().mockResolvedValue('https://signed'),
    };
    const handler = new CreateWorkspaceExportDownloadUrlHandler(
      { findById: jest.fn().mockResolvedValue(found) } as never,
      files as never,
    );
    return { handler, files };
  }

  it('returns a one hour link to the creator', async () => {
    const { handler, files } = setup(record());

    const result = await handler.execute(
      new CreateWorkspaceExportDownloadUrlQuery(WORKSPACE_ID, 'e1', OWNER_ID),
    );

    expect(result.url).toBe('https://signed');
    expect(files.createDownloadUrl).toHaveBeenCalledWith(
      `exports/${WORKSPACE_ID}/e1.zip`,
      'taskmanly-export-2026-11-28.zip',
      3600,
    );
    expect(result.expiresAt.getTime() - Date.now()).toBeGreaterThan(3590_000);
  });

  it('returns 404 to another user and for another workspace', async () => {
    await expect(
      setup(record()).handler.execute(
        new CreateWorkspaceExportDownloadUrlQuery(
          WORKSPACE_ID,
          'e1',
          'someone-else',
        ),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      setup(record()).handler.execute(
        new CreateWorkspaceExportDownloadUrlQuery(
          'other-workspace',
          'e1',
          OWNER_ID,
        ),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([
    [
      record({ status: 'RUNNING', fileKey: null, expiresAt: null }),
      'Export is not ready',
    ],
    [record({ status: 'EXPIRED' }), 'Export has expired'],
    [record({ expiresAt: new Date(Date.now() - 1000) }), 'Export has expired'],
  ])(
    'returns 409 when the export cannot be downloaded (%#)',
    async (found, message) => {
      await expect(
        setup(found).handler.execute(
          new CreateWorkspaceExportDownloadUrlQuery(
            WORKSPACE_ID,
            'e1',
            OWNER_ID,
          ),
        ),
      ).rejects.toThrow(new ConflictException(message));
    },
  );
});
