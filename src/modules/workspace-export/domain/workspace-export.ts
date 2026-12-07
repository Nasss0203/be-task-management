export const WorkspaceExportStatus = {
  QUEUED: 'QUEUED',
  RUNNING: 'RUNNING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
  EXPIRED: 'EXPIRED',
} as const;

export type WorkspaceExportStatus =
  (typeof WorkspaceExportStatus)[keyof typeof WorkspaceExportStatus];

export const WORKSPACE_EXPORT_LIMITS = {
  maxPages: 5000,
  maxRows: 100000,
  maxTotalAttachmentBytes: 500 * 1024 * 1024,
  maxAttachmentBytes: 100 * 1024 * 1024,
  retentionDays: 7,
  downloadUrlSeconds: 60 * 60,
  recentListSize: 10,
  staleAfterHours: 6,
} as const;

export type WorkspaceExport = {
  id: string;
  workspaceId: string;
  requestedBy: string;
  status: WorkspaceExportStatus;
  fileKey: string | null;
  fileSize: number | null;
  pageCount: number;
  databaseCount: number;
  attachmentCount: number;
  skippedCount: number;
  errorMessage: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  expiresAt: Date | null;
};

export type WorkspaceExportResult = {
  fileKey: string;
  fileSize: number;
  pageCount: number;
  databaseCount: number;
  attachmentCount: number;
  skippedCount: number;
  expiresAt: Date;
};

export class WorkspaceExportLimitError extends Error {}

export function workspaceExportFileKey(
  workspaceId: string,
  exportId: string,
): string {
  return `private/exports/${workspaceId}/${exportId}.zip`;
}
