import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ADMIN_CHANGE_NOTIFIER,
  type AdminChangeNotifier,
} from 'src/shared/application/ports/realtime-publisher.port';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminRetriedJobResponseDto } from '../../dto/response/admin-failed-jobs.response.dto';
import type { AdminActionRecorder } from '../../ports/admin-action-recorder.port';
import type { AdminFailedJobStore } from '../../ports/admin-failed-job-store.port';
import { withAdminQueueTimeout } from '../../queries/admin-queue-timeout';
import { RetryAdminFailedJobCommand } from './retry-admin-failed-job.command';

@Injectable()
export class RetryAdminFailedJobHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.FailedJobStore)
    private readonly store: AdminFailedJobStore,
    @Inject(ADMIN_TYPES.ports.ActionRecorder)
    private readonly recorder: AdminActionRecorder,
    @Inject(ADMIN_CHANGE_NOTIFIER)
    private readonly notifier: AdminChangeNotifier,
  ) {}

  async execute(
    command: RetryAdminFailedJobCommand,
  ): Promise<AdminRetriedJobResponseDto> {
    const outcome = await withAdminQueueTimeout(
      this.store.retryFailedJob(command.queue, command.jobId),
    );

    if (outcome.kind === 'QUEUE_NOT_FOUND') {
      throw new NotFoundException('Queue not found');
    }

    if (outcome.kind === 'JOB_NOT_FOUND') {
      throw new NotFoundException('Job not found');
    }

    if (outcome.kind === 'NOT_FAILED') {
      throw new ConflictException('Job is no longer in the failed state');
    }

    await this.recorder.record({
      actor: { userId: command.actorUserId, ...command.client },
      action: 'JOB_RETRIED',
      targetType: 'JOB',
      targetId: null,
      changes: {
        queue: command.queue,
        jobId: command.jobId,
        jobName: outcome.job.name,
        attemptsMade: outcome.job.attemptsMade,
      },
    });
    this.notifier.notify('jobs');

    return {
      queue: command.queue,
      jobId: command.jobId,
      jobName: outcome.job.name,
      retriedAt: new Date(),
    };
  }
}
