import { randomUUID } from 'crypto';
import { extname } from 'path';

export function buildAttachmentStorageKey(input: {
  workspaceId: string;
  commentId?: string;
  pageBlockId?: string;
  fileName: string;
}): string {
  const ext = extname(input.fileName).toLowerCase();

  const safeName = input.fileName
    .replace(ext, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .toLowerCase()
    .slice(0, 100);

  const id = randomUUID();

  if (input.commentId) {
    return `workspaces/${input.workspaceId}/comments/${input.commentId}/${id}-${safeName}${ext}`;
  }

  if (input.pageBlockId) {
    return `workspaces/${input.workspaceId}/page-blocks/${input.pageBlockId}/${id}-${safeName}${ext}`;
  }

  return `workspaces/${input.workspaceId}/files/${id}-${safeName}${ext}`;
}
