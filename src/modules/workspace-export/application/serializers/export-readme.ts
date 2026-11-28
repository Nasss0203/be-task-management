import { AttachmentProvider } from 'src/modules/attachment/domain/enums/attachment-provider.enum';

import type { ExportAttachment } from '../ports/workspace-export-source.port';

export type SkippedFile = { fileName: string; reason: string };

export type AttachmentLimits = {
  maxAttachmentBytes: number;
  maxTotalAttachmentBytes: number;
};

const DOWNLOADABLE_PROVIDERS = new Set<AttachmentProvider>([
  AttachmentProvider.R2,
  AttachmentProvider.S3,
]);

export function planAttachments(
  attachments: ExportAttachment[],
  limits: AttachmentLimits,
): { included: ExportAttachment[]; skipped: SkippedFile[] } {
  const included: ExportAttachment[] = [];
  const skipped: SkippedFile[] = [];
  let total = 0;

  for (const attachment of attachments) {
    const reason = !DOWNLOADABLE_PROVIDERS.has(attachment.provider)
      ? 'Lưu ở dịch vụ ngoài, không tải kèm được'
      : !attachment.storageKey
        ? 'Không có file gốc'
        : attachment.size > limits.maxAttachmentBytes
          ? 'Lớn hơn 100 MB'
          : total + attachment.size > limits.maxTotalAttachmentBytes
            ? 'Vượt tổng 500 MB của bản export'
            : null;

    if (reason) {
      skipped.push({ fileName: attachment.fileName, reason });
      continue;
    }

    included.push(attachment);
    total += attachment.size;
  }

  return { included, skipped };
}

function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function buildExportReadme(input: {
  workspaceName: string;
  exportedBy: string;
  exportedAt: Date;
  pageCount: number;
  databaseCount: number;
  attachmentCount: number;
  skipped: SkippedFile[];
}): string {
  const lines = [
    `# Taskmanly export: ${input.workspaceName}`,
    '',
    `- Thời điểm export: ${input.exportedAt.toISOString()}`,
    `- Người export: ${input.exportedBy}`,
    `- Page: ${input.pageCount} · Database: ${input.databaseCount} · File đính kèm: ${input.attachmentCount}`,
    '',
    '## Cấu trúc',
    '',
    '- `pages/`: mỗi page một file Markdown; page con nằm trong thư mục cùng tên với page cha.',
    '- `databases/`: mỗi database một file CSV (UTF-8 có BOM, mở được bằng Excel), đủ mọi dòng và cột.',
    '- `files/`: file đính kèm của các page.',
    '- Chỉ có các page bạn đọc được lúc export. Nội dung trang riêng của từng dòng database không có trong bản export.',
  ];

  if (input.skipped.length > 0) {
    lines.push(
      '',
      '## File không đưa vào',
      '',
      '| File | Lý do |',
      '| --- | --- |',
      ...input.skipped.map(
        (file) => `| ${cell(file.fileName)} | ${cell(file.reason)} |`,
      ),
    );
  }

  return `${lines.join('\n')}\n`;
}
