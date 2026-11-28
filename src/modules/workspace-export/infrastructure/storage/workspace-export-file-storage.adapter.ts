import { Injectable } from '@nestjs/common';
import { createReadStream } from 'fs';
import type { Readable } from 'stream';

import { AttachmentProvider } from 'src/modules/attachment/domain/enums/attachment-provider.enum';
import { AwsS3StorageService } from 'src/shared/infrastructure/storage/aws-s3-storage.service';
import { StorageService } from 'src/shared/infrastructure/storage/storage.service';

import type { WorkspaceExportFileStorage } from '../../application/ports/workspace-export-files.port';

@Injectable()
export class WorkspaceExportFileStorageAdapter implements WorkspaceExportFileStorage {
  constructor(
    private readonly r2: StorageService,
    private readonly s3: AwsS3StorageService,
  ) {}

  async openAttachment(
    provider: AttachmentProvider,
    key: string,
  ): Promise<Readable | null> {
    if (provider === AttachmentProvider.R2) return this.r2.openReadStream(key);
    if (provider === AttachmentProvider.S3) return this.s3.openReadStream(key);
    return null;
  }

  async uploadZip(key: string, filePath: string, size: number): Promise<void> {
    await this.r2.uploadStream({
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
    const { downloadUrl } = await this.r2.createDownloadUrl({
      key,
      fileName,
      contentType: 'application/zip',
      expiresIn: expiresInSeconds,
    });
    return downloadUrl;
  }

  async delete(key: string): Promise<void> {
    await this.r2.deleteFile(key);
  }
}
