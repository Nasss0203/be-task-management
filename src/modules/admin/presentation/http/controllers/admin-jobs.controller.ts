import { Controller, Get, Inject, UseGuards } from '@nestjs/common';

import { AdminRateLimit } from 'src/common/decorator/rate-limit.decorator';
import { RequireSystemRoles } from 'src/common/decorator/require-system-roles.decorator';
import { ResponseMessage } from 'src/common/decorator/response-message.decorator';
import { SystemRole } from 'src/modules/identity/identity.types';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminJobQueuesResponseDto } from '../../../application/dto/response/admin-job-queues.response.dto';
import { GetAdminJobQueuesHandler } from '../../../application/queries/get-admin-job-queues/get-admin-job-queues.handler';
import { ADMIN_PERMISSIONS } from '../../../domain/permissions/admin-permission-code';
import { RequireAdminPermissions } from '../decorators/require-admin-permissions.decorator';
import { AdminPermissionGuard } from '../guards/admin-permission.guard';

@Controller('admin/jobs')
@UseGuards(AdminPermissionGuard)
export class AdminJobsController {
  constructor(
    @Inject(ADMIN_TYPES.applications.GetAdminJobQueuesHandler)
    private readonly getQueuesHandler: GetAdminJobQueuesHandler,
  ) {}

  @Get('queues')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.JOBS_READ)
  @ResponseMessage('Get job queues successfully')
  getQueues(): Promise<AdminJobQueuesResponseDto> {
    return this.getQueuesHandler.execute();
  }
}
