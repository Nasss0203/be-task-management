import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';

import { AttachmentProvider } from 'src/modules/attachment/domain/enums/attachment-provider.enum';
import { AwsS3StorageService } from 'src/shared/infrastructure/storage/aws-s3-storage.service';

import { WorkspaceExportFileStorageAdapter } from './workspace-export-file-storage.adapter';

describe('WorkspaceExportFileStorageAdapter', () => {
  const s3 = {
    upload: jest.fn(),
    getSignedDownloadUrl: jest.fn(),
    openReadStream: jest.fn(),
    delete: jest.fn(),
  };
  const adapter = new WorkspaceExportFileStorageAdapter(
    s3 as unknown as AwsS3StorageService,
  );
  const tempDir = mkdtempSync(join(tmpdir(), 'workspace-export-'));
  const zipPath = join(tempDir, 'export.zip');
  writeFileSync(zipPath, 'zip');

  beforeEach(() => jest.clearAllMocks());

  afterAll(() => rmSync(tempDir, { recursive: true, force: true }));

  it('uploads the zip to S3 as application/zip', async () => {
    await adapter.uploadZip('private/exports/ws-1/ex-1.zip', zipPath, 3);

    const [[uploaded]] = s3.upload.mock.calls as [
      [
        {
          key: string;
          body: Readable;
          contentLength: number;
          contentType: string;
        },
      ],
    ];
    expect(uploaded).toMatchObject({
      key: 'private/exports/ws-1/ex-1.zip',
      contentLength: 3,
      contentType: 'application/zip',
    });
    expect(uploaded.body).toBeInstanceOf(Readable);
    uploaded.body.destroy();
  });

  it('signs the download URL with the zip file name', async () => {
    s3.getSignedDownloadUrl.mockResolvedValue('https://s3.example/zip');

    await expect(
      adapter.createDownloadUrl(
        'private/exports/ws-1/ex-1.zip',
        'Team.zip',
        600,
      ),
    ).resolves.toBe('https://s3.example/zip');
    expect(s3.getSignedDownloadUrl).toHaveBeenCalledWith(
      'private/exports/ws-1/ex-1.zip',
      600,
      { fileName: 'Team.zip', contentType: 'application/zip' },
    );
  });

  it('deletes the zip from S3', async () => {
    await adapter.delete('private/exports/ws-1/ex-1.zip');

    expect(s3.delete).toHaveBeenCalledWith('private/exports/ws-1/ex-1.zip');
  });

  it('opens only S3 attachments', async () => {
    const stream = Readable.from(['x']);
    s3.openReadStream.mockResolvedValue(stream);

    await expect(
      adapter.openAttachment(AttachmentProvider.S3, 'private/k1'),
    ).resolves.toBe(stream);
    await expect(
      adapter.openAttachment(AttachmentProvider.R2, 'k2'),
    ).resolves.toBeNull();
    await expect(
      adapter.openAttachment(AttachmentProvider.CLOUDINARY, 'k3'),
    ).resolves.toBeNull();
    expect(s3.openReadStream).toHaveBeenCalledTimes(1);
    expect(s3.openReadStream).toHaveBeenCalledWith('private/k1');
  });
});
