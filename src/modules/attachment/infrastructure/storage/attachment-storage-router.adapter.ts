import { ConflictException, Injectable } from '@nestjs/common';
import type {
  AttachmentStoragePort,
  AttachmentStorageUploadResult,
  UploadAttachmentStorageInput,
} from '../../application/ports/attachment-storage.port';
import { AttachmentProvider } from '../../domain/enums/attachment-provider.enum';
import { S3AttachmentStorageAdapter } from './s3-attachment-storage.adapter';

@Injectable()
export class AttachmentStorageRouterAdapter implements AttachmentStoragePort {
  constructor(private readonly s3Storage: S3AttachmentStorageAdapter) {}

  upload(
    input: UploadAttachmentStorageInput,
  ): Promise<AttachmentStorageUploadResult> {
    return this.s3Storage.upload(input);
  }

  async createDownloadUrl({
    provider,
    ...input
  }: {
    provider: AttachmentProvider;
    key: string;
    fileName: string;
    contentType?: string;
  }): Promise<{ downloadUrl: string; expiresIn: number }> {
    if (provider !== AttachmentProvider.S3) {
      throw new ConflictException({
        code: 'ATTACHMENT_FILE_UNAVAILABLE',
        message:
          'This file is stored in a storage service that is no longer available.',
      });
    }

    return this.s3Storage.createDownloadUrl(input);
  }

  async delete(input: {
    provider: AttachmentProvider;
    key: string;
  }): Promise<void> {
    if (input.provider === AttachmentProvider.S3) {
      await this.s3Storage.delete(input.key);
    }
  }
}
