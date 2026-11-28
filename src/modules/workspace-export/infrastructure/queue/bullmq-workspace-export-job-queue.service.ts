import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';

import type { WorkspaceExportJobQueue } from '../../application/ports/workspace-export-files.port';
import {
  RUN_WORKSPACE_EXPORT_JOB,
  WORKSPACE_EXPORT_ATTEMPTS,
  WORKSPACE_EXPORT_QUEUE,
} from './workspace-export-queue.constants';

@Injectable()
export class BullMqWorkspaceExportJobQueue implements WorkspaceExportJobQueue {
  constructor(
    @InjectQueue(WORKSPACE_EXPORT_QUEUE)
    private readonly queue: Queue,
  ) {}

  async enqueue(exportId: string): Promise<void> {
    await this.queue.add(
      RUN_WORKSPACE_EXPORT_JOB,
      { exportId },
      {
        jobId: `workspace-export-${exportId}`,
        attempts: WORKSPACE_EXPORT_ATTEMPTS,
        backoff: { type: 'exponential', delay: 10000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 100 },
      },
    );
  }
}
