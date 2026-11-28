import type {
  WorkspaceExport,
  WorkspaceExportStatus,
} from '../../domain/workspace-export';

export class WorkspaceExportDto {
  constructor(
    public readonly id: string,
    public readonly status: WorkspaceExportStatus,
    public readonly fileSize: number | null,
    public readonly pageCount: number,
    public readonly databaseCount: number,
    public readonly attachmentCount: number,
    public readonly skippedCount: number,
    public readonly errorMessage: string | null,
    public readonly createdAt: Date,
    public readonly startedAt: Date | null,
    public readonly finishedAt: Date | null,
    public readonly expiresAt: Date | null,
  ) {}

  static fromDomain(record: WorkspaceExport): WorkspaceExportDto {
    return new WorkspaceExportDto(
      record.id,
      record.status,
      record.fileSize,
      record.pageCount,
      record.databaseCount,
      record.attachmentCount,
      record.skippedCount,
      record.errorMessage,
      record.createdAt,
      record.startedAt,
      record.finishedAt,
      record.expiresAt,
    );
  }
}
