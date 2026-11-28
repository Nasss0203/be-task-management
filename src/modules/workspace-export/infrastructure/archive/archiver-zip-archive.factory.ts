import { Injectable } from '@nestjs/common';
import archiver from 'archiver';
import { createWriteStream, type WriteStream } from 'fs';
import type { Readable } from 'stream';

import type {
  ZipArchiveFactory,
  ZipArchiveWriter,
} from '../../application/ports/workspace-export-files.port';

class ArchiverZipWriter implements ZipArchiveWriter {
  private readonly archive = archiver('zip', { zlib: { level: 6 } });
  private readonly output: WriteStream;
  private readonly closed: Promise<void>;

  constructor(filePath: string) {
    this.output = createWriteStream(filePath);
    this.closed = new Promise((resolve, reject) => {
      this.output.on('close', () => resolve());
      this.output.on('error', reject);
      this.archive.on('error', reject);
      this.archive.on('warning', reject);
    });
    this.closed.catch(() => undefined);
    this.archive.pipe(this.output);
  }

  addText(name: string, text: string): void {
    this.archive.append(text, { name });
  }

  addStream(name: string, stream: Readable): Promise<void> {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        this.archive.off('entry', onEntry);
        this.archive.off('error', onError);
        stream.off('error', onError);
      };
      const onEntry = (entry: archiver.EntryData) => {
        if (entry.name !== name) return;
        cleanup();
        resolve();
      };
      const onError = (error: Error) => {
        cleanup();
        reject(error);
      };

      this.archive.on('entry', onEntry);
      this.archive.on('error', onError);
      stream.on('error', onError);
      this.archive.append(stream, { name });
    });
  }

  async finalize(): Promise<number> {
    await this.archive.finalize();
    await this.closed;
    return this.archive.pointer();
  }

  abort(): void {
    this.archive.abort();
    this.output.destroy();
  }
}

@Injectable()
export class ArchiverZipArchiveFactory implements ZipArchiveFactory {
  create(filePath: string): ZipArchiveWriter {
    return new ArchiverZipWriter(filePath);
  }
}
