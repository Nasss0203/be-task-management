import { ConflictException, ServiceUnavailableException } from '@nestjs/common';

import type { WorkspaceExport } from '../../../domain/workspace-export';
import { RequestWorkspaceExportCommand } from './request-workspace-export.command';
import { RequestWorkspaceExportHandler } from './request-workspace-export.handler';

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

describe('RequestWorkspaceExportHandler', () => {
  it('creates a queued export and enqueues it', async () => {
    const exports = {
      createQueued: jest.fn().mockResolvedValue(record({ status: 'QUEUED' })),
    };
    const queue = { enqueue: jest.fn() };

    const result = await new RequestWorkspaceExportHandler(
      exports as never,
      queue,
    ).execute(new RequestWorkspaceExportCommand(WORKSPACE_ID, OWNER_ID));

    expect(result.status).toBe('QUEUED');
    expect(queue.enqueue).toHaveBeenCalledWith('e1');
  });

  it('returns 409 when an export is already queued or running', async () => {
    const exports = { createQueued: jest.fn().mockResolvedValue(null) };
    const queue = { enqueue: jest.fn() };

    await expect(
      new RequestWorkspaceExportHandler(exports as never, queue).execute(
        new RequestWorkspaceExportCommand(WORKSPACE_ID, OWNER_ID),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('fails the row and returns 503 when the queue is down', async () => {
    const exports = {
      createQueued: jest.fn().mockResolvedValue(record({ status: 'QUEUED' })),
      markFailed: jest.fn(),
    };
    const queue = { enqueue: jest.fn().mockRejectedValue(new Error('redis')) };

    await expect(
      new RequestWorkspaceExportHandler(exports as never, queue).execute(
        new RequestWorkspaceExportCommand(WORKSPACE_ID, OWNER_ID),
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(exports.markFailed).toHaveBeenCalledWith(
      'e1',
      'Could not start the export.',
    );
  });
});
