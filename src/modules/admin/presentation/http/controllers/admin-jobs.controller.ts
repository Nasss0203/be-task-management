import {
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { Auth } from 'src/common/decorator/auth.decorator';
import {
  AdminRateLimit,
  StrictWriteRateLimit,
} from 'src/common/decorator/rate-limit.decorator';
import { RequireSystemRoles } from 'src/common/decorator/require-system-roles.decorator';
import { ResponseMessage } from 'src/common/decorator/response-message.decorator';
import type { IUserJwtPayload } from 'src/modules/identity/identity-jwt.types';
import { SystemRole } from 'src/modules/identity/identity.types';

import { ADMIN_TYPES } from '../../../admin.types';
import { RetryAdminFailedJobCommand } from '../../../application/commands/retry-admin-failed-job/retry-admin-failed-job.command';
import { RetryAdminFailedJobHandler } from '../../../application/commands/retry-admin-failed-job/retry-admin-failed-job.handler';
import { ListAdminFailedJobsRequestDto } from '../../../application/dto/request/list-admin-failed-jobs.request.dto';
import {
  AdminFailedJobListResponseDto,
  AdminRetriedJobResponseDto,
} from '../../../application/dto/response/admin-failed-jobs.response.dto';
import { AdminJobQueuesResponseDto } from '../../../application/dto/response/admin-job-queues.response.dto';
import { GetAdminJobQueuesHandler } from '../../../application/queries/get-admin-job-queues/get-admin-job-queues.handler';
import { ListAdminFailedJobsHandler } from '../../../application/queries/list-admin-failed-jobs/list-admin-failed-jobs.handler';
import { ListAdminFailedJobsQuery } from '../../../application/queries/list-admin-failed-jobs/list-admin-failed-jobs.query';
import { ADMIN_PERMISSIONS } from '../../../domain/permissions/admin-permission-code';
import { adminRequestClientOf } from '../admin-request-client';
import { RequireAdminPermissions } from '../decorators/require-admin-permissions.decorator';
import { AdminPermissionGuard } from '../guards/admin-permission.guard';

@Controller('admin/jobs')
@UseGuards(AdminPermissionGuard)
export class AdminJobsController {
  constructor(
    @Inject(ADMIN_TYPES.applications.GetAdminJobQueuesHandler)
    private readonly getQueuesHandler: GetAdminJobQueuesHandler,
    @Inject(ADMIN_TYPES.applications.ListAdminFailedJobsHandler)
    private readonly listFailedJobsHandler: ListAdminFailedJobsHandler,
    @Inject(ADMIN_TYPES.applications.RetryAdminFailedJobHandler)
    private readonly retryFailedJobHandler: RetryAdminFailedJobHandler,
  ) {}

  @Get('queues')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.JOBS_READ)
  @ResponseMessage('Get job queues successfully')
  getQueues(): Promise<AdminJobQueuesResponseDto> {
    return this.getQueuesHandler.execute();
  }

  @Get('queues/:queue/failed')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.JOBS_READ)
  @ResponseMessage('Get failed jobs successfully')
  listFailedJobs(
    @Param('queue') queue: string,
    @Query() request: ListAdminFailedJobsRequestDto,
  ): Promise<AdminFailedJobListResponseDto> {
    return this.listFailedJobsHandler.execute(
      new ListAdminFailedJobsQuery(queue, request.page, request.limit),
    );
  }

  @Post('queues/:queue/failed/:jobId/retry')
  @StrictWriteRateLimit()
  @RequireSystemRoles(SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.JOBS_RETRY)
  @ResponseMessage('Retry job successfully')
  retryFailedJob(
    @Auth() actor: IUserJwtPayload,
    @Param('queue') queue: string,
    @Param('jobId') jobId: string,
    @Req() req: Request,
  ): Promise<AdminRetriedJobResponseDto> {
    return this.retryFailedJobHandler.execute(
      new RetryAdminFailedJobCommand(
        actor.id,
        queue,
        jobId,
        adminRequestClientOf(req),
      ),
    );
  }
}
