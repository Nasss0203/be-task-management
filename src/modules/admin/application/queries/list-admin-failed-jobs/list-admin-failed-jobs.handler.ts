import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminFailedJobListResponseDto } from '../../dto/response/admin-failed-jobs.response.dto';
import type { AdminFailedJobStore } from '../../ports/admin-failed-job-store.port';
import { withAdminQueueTimeout } from '../admin-queue-timeout';
import { ListAdminFailedJobsQuery } from './list-admin-failed-jobs.query';

@Injectable()
export class ListAdminFailedJobsHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.FailedJobStore)
    private readonly store: AdminFailedJobStore,
  ) {}

  async execute(
    query: ListAdminFailedJobsQuery,
  ): Promise<AdminFailedJobListResponseDto> {
    const start = (query.page - 1) * query.limit;
    const result = await withAdminQueueTimeout(
      this.store.readFailedJobs(query.queue, start, start + query.limit - 1),
    );

    if (!result) {
      throw new NotFoundException('Queue not found');
    }

    return {
      queue: query.queue,
      items: result.jobs,
      total: result.total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(result.total / query.limit),
    };
  }
}
