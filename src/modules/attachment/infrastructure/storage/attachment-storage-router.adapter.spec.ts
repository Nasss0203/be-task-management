import { ConflictException } from '@nestjs/common';
import { AttachmentProvider } from '../../domain/enums/attachment-provider.enum';
import { AttachmentStorageRouterAdapter } from './attachment-storage-router.adapter';
import { S3AttachmentStorageAdapter } from './s3-attachment-storage.adapter';

describe('AttachmentStorageRouterAdapter', () => {
  const s3Upload = jest.fn();
  const s3CreateDownloadUrl = jest.fn();
  const s3Delete = jest.fn();
  const adapter = new AttachmentStorageRouterAdapter({
    upload: s3Upload,
    createDownloadUrl: s3CreateDownloadUrl,
    delete: s3Delete,
  } as unknown as S3AttachmentStorageAdapter);
  const input = {
    filePath: '/tmp/upload',
    size: 4,
    workspaceId: 'ws-1',
    commentId: null,
    pageBlockId: null,
    fileName: 'test.pdf',
    mimeType: 'application/pdf',
    uploadedBy: 'user-1',
  };

  beforeEach(() => jest.clearAllMocks());

  it.each(['image/png', 'application/pdf'])(
    'uploads %s to S3',
    async (mimeType) => {
      await adapter.upload({ ...input, mimeType });

      expect(s3Upload).toHaveBeenCalledWith({ ...input, mimeType });
    },
  );

  it('signs S3 download URLs with S3', async () => {
    s3CreateDownloadUrl.mockResolvedValue({
      downloadUrl: 'https://s3.example/file',
      expiresIn: 300,
    });

    await expect(
      adapter.createDownloadUrl({
        provider: AttachmentProvider.S3,
        key: 'private/key',
        fileName: 'test.pdf',
      }),
    ).resolves.toEqual({
      downloadUrl: 'https://s3.example/file',
      expiresIn: 300,
    });
    expect(s3CreateDownloadUrl).toHaveBeenCalledWith({
      key: 'private/key',
      fileName: 'test.pdf',
    });
  });

  it.each([AttachmentProvider.R2, AttachmentProvider.CLOUDINARY])(
    'rejects %s download URLs because that storage is gone',
    async (provider) => {
      const result = adapter.createDownloadUrl({
        provider,
        key: 'key',
        fileName: 'test.pdf',
      });

      await expect(result).rejects.toBeInstanceOf(ConflictException);
      await expect(result).rejects.toMatchObject({
        response: { code: 'ATTACHMENT_FILE_UNAVAILABLE' },
      });
      expect(s3CreateDownloadUrl).not.toHaveBeenCalled();
    },
  );

  it('deletes only S3 objects', async () => {
    await adapter.delete({ provider: AttachmentProvider.S3, key: 'k1' });
    await adapter.delete({ provider: AttachmentProvider.R2, key: 'k2' });
    await adapter.delete({
      provider: AttachmentProvider.CLOUDINARY,
      key: 'k3',
    });

    expect(s3Delete).toHaveBeenCalledTimes(1);
    expect(s3Delete).toHaveBeenCalledWith('k1');
  });
});
