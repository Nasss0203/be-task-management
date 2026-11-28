import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  WORKSPACE_EXPORT_LIMITS,
  WorkspaceExportStatus,
} from '../../../domain/workspace-export';
import { WORKSPACE_EXPORT_TYPES } from '../../../workspace-export.types';
import type { WorkspaceExportFileStorage } from '../../ports/workspace-export-files.port';
import { WorkspaceExportDownloadUrlDto } from '../../dto/workspace-export-download-url.dto';
import type { WorkspaceExportRepository } from '../../ports/workspace-export.repository.port';
import type { CreateWorkspaceExportDownloadUrlQuery } from './create-workspace-export-download-url.query';

@Injectable()
export class CreateWorkspaceExportDownloadUrlHandler {
  constructor(
    @Inject(WORKSPACE_EXPORT_TYPES.repositories.WorkspaceExportRepository)
    private readonly exports: WorkspaceExportRepository,

    @Inject(WORKSPACE_EXPORT_TYPES.ports.WorkspaceExportFileStorage)
    private readonly files: WorkspaceExportFileStorage,
  ) {}

  async execute({
    workspaceId,
    exportId,
    actorId,
  }: CreateWorkspaceExportDownloadUrlQuery): Promise<WorkspaceExportDownloadUrlDto> {
    const record = await this.exports.findById(exportId);

    if (
      !record ||
      record.workspaceId !== workspaceId ||
      record.requestedBy !== actorId
    ) {
      throw new NotFoundException('Export not found');
    }

    const now = new Date();

    if (
      record.status === WorkspaceExportStatus.EXPIRED ||
      (record.expiresAt && record.expiresAt <= now)
    ) {
      throw new ConflictException('Export has expired');
    }

    if (record.status !== WorkspaceExportStatus.SUCCEEDED || !record.fileKey) {
      throw new ConflictException('Export is not ready');
    }

    const url = await this.files.createDownloadUrl(
      record.fileKey,
      `taskmanly-export-${record.createdAt.toISOString().slice(0, 10)}.zip`,
      WORKSPACE_EXPORT_LIMITS.downloadUrlSeconds,
    );

    return new WorkspaceExportDownloadUrlDto(
      url,
      new Date(
        now.getTime() + WORKSPACE_EXPORT_LIMITS.downloadUrlSeconds * 1000,
      ),
    );
  }
}
