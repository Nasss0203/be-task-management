import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';

import { AdminRateLimit } from 'src/common/decorator/rate-limit.decorator';
import { RequireSystemRoles } from 'src/common/decorator/require-system-roles.decorator';
import { ResponseMessage } from 'src/common/decorator/response-message.decorator';
import { SystemRole } from 'src/modules/identity/identity.types';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminAiPeriodRequestDto } from '../../../application/dto/request/admin-ai-period.request.dto';
import { AdminNotificationOverviewResponseDto } from '../../../application/dto/response/admin-notification-overview.response.dto';
import { GetAdminNotificationOverviewHandler } from '../../../application/queries/get-admin-notification-overview/get-admin-notification-overview.handler';
import { GetAdminNotificationOverviewQuery } from '../../../application/queries/get-admin-notification-overview/get-admin-notification-overview.query';
import { ADMIN_PERMISSIONS } from '../../../domain/permissions/admin-permission-code';
import { RequireAdminPermissions } from '../decorators/require-admin-permissions.decorator';
import { AdminPermissionGuard } from '../guards/admin-permission.guard';

@Controller('admin/notifications')
@UseGuards(AdminPermissionGuard)
export class AdminNotificationsController {
  constructor(
    @Inject(ADMIN_TYPES.applications.GetAdminNotificationOverviewHandler)
    private readonly getOverviewHandler: GetAdminNotificationOverviewHandler,
  ) {}

  @Get('overview')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.NOTIFICATIONS_READ)
  @ResponseMessage('Get notification overview successfully')
  getOverview(
    @Query() request: AdminAiPeriodRequestDto,
  ): Promise<AdminNotificationOverviewResponseDto> {
    return this.getOverviewHandler.execute(
      new GetAdminNotificationOverviewQuery(request.days),
    );
  }
}
