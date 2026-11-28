import { Inject, Injectable, Logger } from '@nestjs/common';

import { WORKSPACE_EXPORT_LIMITS } from '../../../domain/workspace-export';
import { WORKSPACE_EXPORT_TYPES } from '../../../workspace-export.types';
import type { WorkspaceExportFileStorage } from '../../ports/workspace-export-files.port';
import type { WorkspaceExportRepository } from '../../ports/workspace-export.repository.port';
import type { ExpireWorkspaceExportsCommand } from './expire-workspace-exports.command';

const HOUR_MS = 60 * 60 * 1000;
const EXPIRE_BATCH = 100;

@Injectable()
export class ExpireWorkspaceExportsHandler {
  private readonly logger = new Logger(ExpireWorkspaceExportsHandler.name);

  constructor(
    @Inject(WORKSPACE_EXPORT_TYPES.repositories.WorkspaceExportRepository)
    private readonly exports: WorkspaceExportRepository,

    @Inject(WORKSPACE_EXPORT_TYPES.ports.WorkspaceExportFileStorage)
    private readonly files: WorkspaceExportFileStorage,
  ) {}

  async execute({ now }: ExpireWorkspaceExportsCommand): Promise<{
    expired: number;
    failed: number;
  }> {
    let expired = 0;

    for (;;) {
      const batch = await this.exports.findExpired(now, EXPIRE_BATCH);

      for (const record of batch) {
        if (record.fileKey) await this.files.delete(record.fileKey);
        await this.exports.markExpired(record.id);
        expired += 1;
      }

      if (batch.length < EXPIRE_BATCH) break;
    }

    const failed = await this.exports.failStale(
      new Date(
        now.getTime() - WORKSPACE_EXPORT_LIMITS.staleAfterHours * HOUR_MS,
      ),
      'Export took too long and was stopped.',
    );

    if (expired > 0 || failed > 0) {
      this.logger.log(
        `Expired ${expired} exports, stopped ${failed} stale exports`,
      );
    }

    return { expired, failed };
  }
}
