import { Injectable } from '@nestjs/common';
import { createReadStream } from 'fs';
import type { Readable } from 'stream';

import { AttachmentProvider } from 'src/modules/attachment/domain/enums/attachment-provider.enum';
import { AwsS3StorageService } from 'src/shared/infrastructure/storage/aws-s3-storage.service';

import type { WorkspaceExportFileStorage } from '../../application/ports/workspace-export-files.port';

@Injectable()
export class WorkspaceExportFileStorageAdapter implements WorkspaceExportFileStorage {
  constructor(private readonly s3: AwsS3StorageService) {}

  async openAttachment(
    provider: AttachmentProvider,
    key: string,
  ): Promise<Readable | null> {
    if (provider !== AttachmentProvider.S3) return null;
    return this.s3.openReadStream(key);
  }

  async uploadZip(key: string, filePath: string, size: number): Promise<void> {
    await this.s3.upload({
      key,
      body: createReadStream(filePath),
      contentLength: size,
      contentType: 'application/zip',
    });
  }

  async createDownloadUrl(
    key: string,
    fileName: string,
    expiresInSeconds: number,
  ): Promise<string> {
    return this.s3.getSignedDownloadUrl(key, expiresInSeconds, {
      fileName,
      contentType: 'application/zip',
    });
  }

  async delete(key: string): Promise<void> {
    await this.s3.delete(key);
  }
}
