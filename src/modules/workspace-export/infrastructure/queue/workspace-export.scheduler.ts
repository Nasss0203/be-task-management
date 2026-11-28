import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';

import {
  EXPIRE_WORKSPACE_EXPORTS_CRON,
  EXPIRE_WORKSPACE_EXPORTS_JOB,
  EXPIRE_WORKSPACE_EXPORTS_SCHEDULER,
  WORKSPACE_EXPORT_QUEUE,
  WORKSPACE_EXPORT_TIME_ZONE,
} from './workspace-export-queue.constants';

@Injectable()
export class WorkspaceExportScheduler implements OnModuleInit {
  private readonly logger = new Logger(WorkspaceExportScheduler.name);

  constructor(
    @InjectQueue(WORKSPACE_EXPORT_QUEUE)
    private readonly queue: Queue,
  ) {}

  onModuleInit(): void {
    this.queue
      .upsertJobScheduler(
        EXPIRE_WORKSPACE_EXPORTS_SCHEDULER,
        {
          pattern: EXPIRE_WORKSPACE_EXPORTS_CRON,
          tz: WORKSPACE_EXPORT_TIME_ZONE,
        },
        {
          name: EXPIRE_WORKSPACE_EXPORTS_JOB,
          opts: { removeOnComplete: true, removeOnFail: 100 },
        },
      )
      .catch((error: unknown) => {
        this.logger.warn(
          `Workspace export scheduler was not registered: ${(error as Error).message}`,
        );
      });
  }
}
