import { buildAttachmentStorageKey } from './attachment-storage-key';

const UUID = '[0-9a-f-]{36}';

describe('buildAttachmentStorageKey', () => {
  it('stores comment files under the comment', () => {
    expect(
      buildAttachmentStorageKey({
        workspaceId: 'ws-1',
        commentId: 'c-1',
        pageBlockId: 'b-1',
        fileName: 'Báo cáo Q4.pdf',
      }),
    ).toMatch(
      new RegExp(`^workspaces/ws-1/comments/c-1/${UUID}-bao-cao-q4\\.pdf$`),
    );
  });

  it.each([
    ['Báo cáo Q4.PDF', 'bao-cao-q4.pdf'],
    ['report.pdf.backup.pdf', 'report.pdf.backup.pdf'],
    ['README', 'readme'],
  ])('keeps a single lower-case extension for %s', (fileName, expected) => {
    const key = buildAttachmentStorageKey({ workspaceId: 'ws-1', fileName });

    expect(key).toMatch(new RegExp(`^workspaces/ws-1/files/${UUID}-`));
    expect(key.slice(key.length - expected.length - 1)).toBe(`-${expected}`);
  });

  it('stores page block files under the block', () => {
    expect(
      buildAttachmentStorageKey({
        workspaceId: 'ws-1',
        pageBlockId: 'b-1',
        fileName: 'Ảnh bìa.png',
      }),
    ).toMatch(
      new RegExp(`^workspaces/ws-1/page-blocks/b-1/${UUID}-anh-bia\\.png$`),
    );
  });

  it('stores other files under the workspace and gives each upload a new id', () => {
    const first = buildAttachmentStorageKey({
      workspaceId: 'ws-1',
      fileName: 'notes.txt',
    });
    const second = buildAttachmentStorageKey({
      workspaceId: 'ws-1',
      fileName: 'notes.txt',
    });

    expect(first).toMatch(
      new RegExp(`^workspaces/ws-1/files/${UUID}-notes\\.txt$`),
    );
    expect(first).not.toBe(second);
  });
});
