import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import type { Job } from 'bullmq';

import { ExpireWorkspaceExportsCommand } from '../../application/commands/expire-workspace-exports/expire-workspace-exports.command';
import { RunWorkspaceExportCommand } from '../../application/commands/run-workspace-export/run-workspace-export.command';
import { RunWorkspaceExportHandler } from '../../application/commands/run-workspace-export/run-workspace-export.handler';
import { ExpireWorkspaceExportsHandler } from '../../application/commands/expire-workspace-exports/expire-workspace-exports.handler';
import {
  EXPIRE_WORKSPACE_EXPORTS_JOB,
  RUN_WORKSPACE_EXPORT_JOB,
  WORKSPACE_EXPORT_ATTEMPTS,
  WORKSPACE_EXPORT_QUEUE,
} from './workspace-export-queue.constants';
import { WORKSPACE_EXPORT_TYPES } from '../../workspace-export.types';

@Processor(WORKSPACE_EXPORT_QUEUE)
export class WorkspaceExportProcessor extends WorkerHost {
  constructor(
    @Inject(WORKSPACE_EXPORT_TYPES.applications.RunWorkspaceExportHandler)
    private readonly runExport: RunWorkspaceExportHandler,

    @Inject(WORKSPACE_EXPORT_TYPES.applications.ExpireWorkspaceExportsHandler)
    private readonly expireExports: ExpireWorkspaceExportsHandler,
  ) {
    super();
  }

  async process(job: Job<{ exportId?: string }>): Promise<void> {
    if (job.name === EXPIRE_WORKSPACE_EXPORTS_JOB) {
      await this.expireExports.execute(new ExpireWorkspaceExportsCommand());
      return;
    }

    if (job.name !== RUN_WORKSPACE_EXPORT_JOB || !job.data.exportId) return;

    const attempts = job.opts.attempts ?? WORKSPACE_EXPORT_ATTEMPTS;
    await this.runExport.execute(
      new RunWorkspaceExportCommand(
        job.data.exportId,
        job.attemptsMade + 1 >= attempts,
      ),
    );
  }
}
