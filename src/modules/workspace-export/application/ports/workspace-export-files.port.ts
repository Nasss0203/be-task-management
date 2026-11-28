import type { Readable } from 'stream';

import type { AttachmentProvider } from 'src/modules/attachment/domain/enums/attachment-provider.enum';

export interface WorkspaceExportFileStorage {
  openAttachment(
    provider: AttachmentProvider,
    key: string,
  ): Promise<Readable | null>;

  uploadZip(key: string, filePath: string, size: number): Promise<void>;

  createDownloadUrl(
    key: string,
    fileName: string,
    expiresInSeconds: number,
  ): Promise<string>;

  delete(key: string): Promise<void>;
}

export interface ZipArchiveWriter {
  addText(name: string, text: string): void;

  addStream(name: string, stream: Readable): Promise<void>;

  finalize(): Promise<number>;

  abort(): void;
}

export interface ZipArchiveFactory {
  create(filePath: string): ZipArchiveWriter;
}

export interface WorkspaceExportJobQueue {
  enqueue(exportId: string): Promise<void>;
}
