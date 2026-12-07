import { AttachmentProvider } from 'src/modules/attachment/domain/enums/attachment-provider.enum';

import { buildExportReadme, planAttachments } from './export-readme';
import {
  attachmentPath,
  buildPagePaths,
  databasePath,
  relativePath,
  safeName,
} from './export-layout';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const C = 'cccccccc-0000-4000-8000-000000000003';
const D = 'dddddddd-0000-4000-8000-000000000004';
const MB = 1024 * 1024;

describe('export layout', () => {
  it('removes forbidden characters, trailing dots and falls back when empty', () => {
    expect(safeName(' a/b:c*?"<>|\u0001d. ', 'x')).toBe('abcd');
    expect(safeName('???', 'Untitled')).toBe('Untitled');
    expect(safeName('x'.repeat(200), 'y')).toHaveLength(80);
  });

  it('nests pages under readable parents and keeps duplicate titles apart', () => {
    const paths = buildPagePaths([
      { id: A, title: 'Dự án', parentPageId: null },
      { id: B, title: 'Ghi chú', parentPageId: A },
      { id: C, title: 'Ghi chú', parentPageId: A },
      {
        id: D,
        title: 'Mồ côi',
        parentPageId: 'eeeeeeee-0000-4000-8000-000000000005',
      },
    ]);

    expect([...paths.values()]).toEqual([
      'pages/Dự án-aaaaaaaa.md',
      'pages/Dự án-aaaaaaaa/Ghi chú-bbbbbbbb.md',
      'pages/Dự án-aaaaaaaa/Ghi chú-cccccccc.md',
      'pages/Mồ côi-dddddddd.md',
    ]);
  });

  it('does not loop forever on a parent cycle', () => {
    const paths = buildPagePaths([
      { id: A, title: 'A', parentPageId: B },
      { id: B, title: 'B', parentPageId: A },
    ]);

    expect(paths.size).toBe(2);
  });

  it('builds database, file and relative paths', () => {
    expect(databasePath('', A)).toBe(
      'databases/Untitled database-aaaaaaaa.csv',
    );
    expect(attachmentPath('ảnh:1.png', 'att')).toBe('files/att-ảnh1.png');
    expect(relativePath('pages/A/B.md', 'databases/x.csv')).toBe(
      '../../databases/x.csv',
    );
  });
});

describe('planAttachments', () => {
  const limits = {
    maxAttachmentBytes: 100 * MB,
    maxTotalAttachmentBytes: 500 * MB,
  };
  const file = (
    id: string,
    size: number,
    provider = AttachmentProvider.S3,
  ) => ({
    id,
    fileName: `${id}.bin`,
    size,
    provider,
    storageKey: `k/${id}`,
  });

  it('skips external, oversized and over-total files', () => {
    const { included, skipped } = planAttachments(
      [
        file('a', 90 * MB),
        file('b', 101 * MB),
        file('c', 1, AttachmentProvider.CLOUDINARY),
        file('r', 1, AttachmentProvider.R2),
        file('d', 90 * MB, AttachmentProvider.S3),
        file('e', 90 * MB),
        file('f', 90 * MB),
        file('g', 90 * MB),
        file('h', 90 * MB),
      ],
      limits,
    );

    expect(included.map((item) => item.id)).toEqual(['a', 'd', 'e', 'f', 'g']);
    expect(skipped).toEqual([
      { fileName: 'b.bin', reason: 'Lớn hơn 100 MB' },
      { fileName: 'c.bin', reason: 'Lưu ở dịch vụ ngoài, không tải kèm được' },
      { fileName: 'r.bin', reason: 'Lưu ở dịch vụ ngoài, không tải kèm được' },
      { fileName: 'h.bin', reason: 'Vượt tổng 500 MB của bản export' },
    ]);
  });

  it('lists skipped files in the README', () => {
    const readme = buildExportReadme({
      workspaceName: 'Team',
      exportedBy: 'An',
      exportedAt: new Date('2026-11-28T10:00:00.000Z'),
      pageCount: 3,
      databaseCount: 1,
      attachmentCount: 0,
      skipped: [{ fileName: 'a|b.zip', reason: 'Lớn hơn 100 MB' }],
    });

    expect(readme).toContain('- Page: 3 · Database: 1 · File đính kèm: 0');
    expect(readme).toContain('| a\\|b.zip | Lớn hơn 100 MB |');
  });
});
