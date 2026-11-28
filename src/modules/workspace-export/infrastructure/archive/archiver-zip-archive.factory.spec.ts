import { readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';

import { ArchiverZipArchiveFactory } from './archiver-zip-archive.factory';

describe('ArchiverZipArchiveFactory', () => {
  const file = join(tmpdir(), `archiver-spec-${process.pid}.zip`);

  afterEach(() => rmSync(file, { force: true }));

  it('writes text and stream entries into a zip file and returns its size', async () => {
    const writer = new ArchiverZipArchiveFactory().create(file);

    writer.addText('pages/Một.md', '# Một\n');
    await writer.addStream('files/a.txt', Readable.from(['hello']));
    const size = await writer.finalize();

    const bytes = readFileSync(file);
    expect(size).toBe(bytes.length);
    expect(bytes.subarray(0, 2).toString()).toBe('PK');
    expect(bytes.includes(Buffer.from('pages/Một.md'))).toBe(true);
    expect(bytes.includes(Buffer.from('files/a.txt'))).toBe(true);
  });

  it('rejects when a source stream fails', async () => {
    const writer = new ArchiverZipArchiveFactory().create(file);
    const broken = new Readable({
      read() {
        this.destroy(new Error('read failed'));
      },
    });

    await expect(writer.addStream('files/b.txt', broken)).rejects.toThrow(
      'read failed',
    );
    writer.abort();
  });
});
