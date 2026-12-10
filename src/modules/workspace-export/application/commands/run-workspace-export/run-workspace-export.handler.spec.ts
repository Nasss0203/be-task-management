import { existsSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';

import type { Page } from 'src/modules/content/domain/aggregates/page/page.aggregate';
import type { AuthorizationService } from 'src/modules/permission/application/services/authorization.service';

import type { WorkspaceExport } from '../../../domain/workspace-export';
import { RunWorkspaceExportCommand } from './run-workspace-export.command';
import { RunWorkspaceExportHandler } from './run-workspace-export.handler';

const EXPORT_ID = '99999999-0000-4000-8000-000000000001';
const WORKSPACE_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const USER_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const TEMP_FILE = join(tmpdir(), `workspace-export-${EXPORT_ID}.zip`);

function page(id: string, title: string): Page {
  return {
    getId: () => id,
    getTitle: () => title,
    getParentPageId: () => null,
  } as unknown as Page;
}

function record(overrides: Partial<WorkspaceExport> = {}): WorkspaceExport {
  return {
    id: EXPORT_ID,
    workspaceId: WORKSPACE_ID,
    requestedBy: USER_ID,
    status: 'QUEUED',
    fileKey: null,
    fileSize: null,
    pageCount: 0,
    databaseCount: 0,
    attachmentCount: 0,
    skippedCount: 0,
    errorMessage: null,
    createdAt: new Date(),
    startedAt: null,
    finishedAt: null,
    expiresAt: null,
    ...overrides,
  };
}

function setup(overrides: { record?: WorkspaceExport | null } = {}) {
  const entries: Record<string, string> = {};
  const writer = {
    addText: jest.fn((name: string, text: string) => {
      entries[name] = text;
    }),
    addStream: jest.fn((name: string) => {
      entries[name] = '<stream>';
      return Promise.resolve();
    }),
    finalize: jest.fn(() => {
      writeFileSync(TEMP_FILE, 'zip');
      return Promise.resolve(1234);
    }),
    abort: jest.fn(),
  };
  const exports = {
    findById: jest
      .fn()
      .mockResolvedValue(
        overrides.record === undefined ? record() : overrides.record,
      ),
    markRunning: jest.fn(),
    markSucceeded: jest.fn(),
    markFailed: jest.fn(),
  };
  const source = {
    findActiveWorkspaceName: jest.fn().mockResolvedValue('Team'),
    findUserName: jest.fn().mockResolvedValue('An'),
    findWorkspacePeople: jest.fn().mockResolvedValue(new Map()),
    findPageBlocks: jest.fn().mockResolvedValue([]),
    findDatabases: jest
      .fn()
      .mockResolvedValue([
        { id: 'db-1', pageId: 'p1', name: 'Tasks', properties: [] },
      ]),
    countRows: jest.fn().mockResolvedValue(2),
    findRows: jest.fn().mockResolvedValue([]),
    findAttachments: jest.fn().mockResolvedValue([
      {
        id: 'f1',
        fileName: 'a.png',
        size: 10,
        provider: 'S3',
        storageKey: 'k1',
      },
      {
        id: 'f2',
        fileName: 'b.png',
        size: 10,
        provider: 'S3',
        storageKey: 'k2',
      },
    ]),
  };
  const files = {
    openAttachment: jest
      .fn()
      .mockResolvedValueOnce(Readable.from(['x']))
      .mockRejectedValueOnce(new Error('NoSuchKey')),
    uploadZip: jest.fn(),
  };
  const pages = {
    findAccessibleByWorkspace: jest
      .fn()
      .mockResolvedValue([
        page('p1', 'Một'),
        page('p2', 'Hai'),
        page('p3', 'Ba'),
      ]),
  };
  const authorization = {
    authorize: jest.fn(({ target }: { target: { id: string } }) =>
      Promise.resolve(target.id !== 'p2'),
    ),
  };
  const notifications = {
    createNotificationOnce: jest.fn<
      Promise<null>,
      [string, Record<string, unknown>]
    >(),
  };
  const handler = new RunWorkspaceExportHandler(
    exports as never,
    source as never,
    files as never,
    { create: () => writer },
    pages as never,
    authorization as unknown as AuthorizationService,
    notifications as never,
    realtime as never,
  );

  return {
    handler,
    entries,
    writer,
    exports,
    source,
    files,
    pages,
    notifications,
  };
}

const realtime = { publish: jest.fn(), evict: jest.fn() };

beforeEach(() => realtime.publish.mockClear());

describe('RunWorkspaceExportHandler', () => {
  it('exports only readable pages, CSV, readable files and README, then notifies once', async () => {
    const { handler, entries, exports, files, notifications } = setup();

    await handler.execute(new RunWorkspaceExportCommand(EXPORT_ID, false));

    expect(Object.keys(entries).sort()).toEqual([
      'README.md',
      'databases/Tasks-db-1.csv',
      'files/f1-a.png',
      'pages/Ba-p3.md',
      'pages/Một-p1.md',
    ]);
    expect(entries['README.md']).toContain('| b.png | Không đọc được file |');
    expect(files.uploadZip).toHaveBeenCalledWith(
      `private/exports/${WORKSPACE_ID}/${EXPORT_ID}.zip`,
      TEMP_FILE,
      1234,
    );
    expect(exports.markSucceeded).toHaveBeenCalledWith(
      EXPORT_ID,
      expect.objectContaining({
        fileSize: 1234,
        pageCount: 2,
        databaseCount: 1,
        attachmentCount: 1,
        skippedCount: 1,
      }) as unknown,
    );
    expect(notifications.createNotificationOnce).toHaveBeenCalledTimes(1);
    expect(notifications.createNotificationOnce.mock.calls[0][1]).toMatchObject(
      {
        receiverId: USER_ID,
        type: 'workspace.export_ready',
      },
    );
    expect(existsSync(TEMP_FILE)).toBe(false);
    expect(realtime.publish).toHaveBeenCalledTimes(2);
    expect(realtime.publish).toHaveBeenLastCalledWith(`user:${USER_ID}`, {
      type: 'workspace-export.changed',
      payload: { exportId: EXPORT_ID, workspaceId: WORKSPACE_ID },
    });
  });

  it('uses the same notification id on every run of the same export', async () => {
    const first = setup();
    const second = setup();

    await first.handler.execute(
      new RunWorkspaceExportCommand(EXPORT_ID, false),
    );
    await second.handler.execute(
      new RunWorkspaceExportCommand(EXPORT_ID, false),
    );

    expect(first.notifications.createNotificationOnce.mock.calls[0][0]).toBe(
      second.notifications.createNotificationOnce.mock.calls[0][0],
    );
  });

  it.each(['SUCCEEDED', 'FAILED', 'EXPIRED'] as const)(
    'does nothing for a %s export',
    async (status) => {
      const { handler, exports } = setup({ record: record({ status }) });

      await handler.execute(new RunWorkspaceExportCommand(EXPORT_ID, true));

      expect(exports.markRunning).not.toHaveBeenCalled();
    },
  );

  it('fails with a clear message when the row limit is exceeded', async () => {
    const { handler, source, exports, notifications, writer } = setup();
    source.countRows.mockResolvedValue(100001);

    await handler.execute(new RunWorkspaceExportCommand(EXPORT_ID, false));

    expect(exports.markFailed).toHaveBeenCalledWith(
      EXPORT_ID,
      'Export is limited to 100000 database rows.',
    );
    expect(writer.addText).not.toHaveBeenCalled();
    expect(notifications.createNotificationOnce.mock.calls[0][1]).toMatchObject(
      {
        type: 'workspace.export_failed',
      },
    );
  });

  it('fails when the workspace has more pages than the limit', async () => {
    const { handler, pages, exports } = setup();
    pages.findAccessibleByWorkspace.mockResolvedValue(
      Array.from({ length: 5001 }, (_, i) => page(`p${i}`, 'x')),
    );

    await handler.execute(new RunWorkspaceExportCommand(EXPORT_ID, false));

    expect(exports.markFailed).toHaveBeenCalledWith(
      EXPORT_ID,
      'Export is limited to 5000 pages.',
    );
  });

  it('rethrows for BullMQ to retry while attempts remain, without failing the export', async () => {
    const { handler, files, exports, notifications, writer } = setup();
    files.uploadZip.mockRejectedValue(new Error('S3 down'));

    await expect(
      handler.execute(new RunWorkspaceExportCommand(EXPORT_ID, false)),
    ).rejects.toThrow('S3 down');

    expect(exports.markFailed).not.toHaveBeenCalled();
    expect(notifications.createNotificationOnce).not.toHaveBeenCalled();
    expect(writer.abort).not.toHaveBeenCalled();
    expect(existsSync(TEMP_FILE)).toBe(false);
    expect(realtime.publish).toHaveBeenCalledTimes(1);
  });

  it('marks FAILED with a short message on the last attempt and removes the temp file', async () => {
    const { handler, source, exports, notifications, writer } = setup();
    source.findRows.mockRejectedValue(
      new Error('connection reset at 10.0.0.1'),
    );

    await expect(
      handler.execute(new RunWorkspaceExportCommand(EXPORT_ID, true)),
    ).rejects.toThrow();

    expect(writer.abort).toHaveBeenCalled();
    expect(exports.markFailed).toHaveBeenCalledWith(
      EXPORT_ID,
      'Export failed. Please try again later.',
    );
    expect(notifications.createNotificationOnce).toHaveBeenCalledTimes(1);
    expect(existsSync(TEMP_FILE)).toBe(false);
    expect(realtime.publish).toHaveBeenCalledTimes(2);
  });

  it('exports an empty workspace with only the README', async () => {
    const { handler, pages, source, entries } = setup();
    pages.findAccessibleByWorkspace.mockResolvedValue([]);
    source.findDatabases.mockResolvedValue([]);
    source.findAttachments.mockResolvedValue([]);

    await handler.execute(new RunWorkspaceExportCommand(EXPORT_ID, false));

    expect(Object.keys(entries)).toEqual(['README.md']);
  });
});
