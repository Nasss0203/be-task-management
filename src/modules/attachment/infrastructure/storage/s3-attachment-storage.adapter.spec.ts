import { ConfigService } from '@nestjs/config';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Readable } from 'stream';
import type { ObjectStoragePort } from 'src/shared/application/ports/object-storage.port';
import { AttachmentProvider } from '../../domain/enums/attachment-provider.enum';
import { buildAttachmentStorageKey } from './attachment-storage-key';
import { S3AttachmentStorageAdapter } from './s3-attachment-storage.adapter';

jest.mock('./attachment-storage-key', () => ({
  buildAttachmentStorageKey: jest.fn(),
}));

describe('S3AttachmentStorageAdapter', () => {
  const objectStorage = {
    upload: jest.fn(),
    delete: jest.fn(),
    getSignedDownloadUrl: jest.fn(),
  };
  const buildStorageKey = jest.mocked(buildAttachmentStorageKey);
  const adapter = new S3AttachmentStorageAdapter(
    objectStorage as ObjectStoragePort,
    {
      getOrThrow: () => 'https://cdn.example.com/',
    } as unknown as ConfigService,
  );
  const imageKey = 'workspaces/ws-1/page-blocks/block-1/uuid-anh-bia.png';
  const imageUrl = `https://cdn.example.com/public/${imageKey}`;
  const tempDir = mkdtempSync(join(tmpdir(), 's3-attachment-'));
  const filePath = join(tempDir, 'upload');
  writeFileSync(filePath, 'file');
  const input = {
    filePath,
    size: 4,
    workspaceId: 'ws-1',
    commentId: null,
    pageBlockId: 'block-1',
    fileName: 'Ảnh bìa.png',
    mimeType: 'image/png',
    uploadedBy: 'user-1',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    buildStorageKey.mockReturnValue(imageKey);
  });

  afterEach(() => {
    for (const [call] of objectStorage.upload.mock.calls as [
      { body: Readable },
    ][]) {
      call.body.destroy();
    }
  });

  afterAll(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('stores displayable images under public/ with a public URL', async () => {
    const expectedBody: unknown = expect.objectContaining({ path: filePath });

    await expect(adapter.upload(input)).resolves.toEqual({
      provider: AttachmentProvider.S3,
      storageKey: `public/${imageKey}`,
      publicId: null,
      url: imageUrl,
      secureUrl: imageUrl,
    });
    expect(buildStorageKey).toHaveBeenCalledWith({
      workspaceId: 'ws-1',
      commentId: undefined,
      pageBlockId: 'block-1',
      fileName: 'Ảnh bìa.png',
    });
    expect(objectStorage.upload).toHaveBeenCalledWith({
      key: `public/${imageKey}`,
      body: expectedBody,
      contentLength: 4,
      contentType: 'image/png',
    });
  });

  it.each(['application/pdf', 'image/svg+xml'])(
    'keeps %s private without a URL',
    async (mimeType) => {
      buildStorageKey.mockReturnValue('workspaces/ws-1/comments/c-1/uuid-f');

      const result = await adapter.upload({
        ...input,
        pageBlockId: null,
        mimeType,
      });

      expect(result).toMatchObject({
        storageKey: 'private/workspaces/ws-1/comments/c-1/uuid-f',
        url: null,
        secureUrl: null,
      });
    },
  );

  it('signs downloads with the original file name', async () => {
    objectStorage.getSignedDownloadUrl.mockResolvedValue('https://signed');

    await expect(
      adapter.createDownloadUrl({
        key: 'private/k',
        fileName: 'Hợp đồng.pdf',
        contentType: 'application/pdf',
      }),
    ).resolves.toEqual({ downloadUrl: 'https://signed', expiresIn: 300 });
    expect(objectStorage.getSignedDownloadUrl).toHaveBeenCalledWith(
      'private/k',
      300,
      { fileName: 'Hợp đồng.pdf', contentType: 'application/pdf' },
    );
  });
});
