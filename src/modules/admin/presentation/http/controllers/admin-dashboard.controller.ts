import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';

import { AdminRateLimit } from 'src/common/decorator/rate-limit.decorator';
import { RequireSystemRoles } from 'src/common/decorator/require-system-roles.decorator';
import { ResponseMessage } from 'src/common/decorator/response-message.decorator';
import { SystemRole } from 'src/modules/identity/identity.types';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminAiPeriodRequestDto } from '../../../application/dto/request/admin-ai-period.request.dto';
import { AdminDashboardOverviewResponseDto } from '../../../application/dto/response/admin-dashboard-overview.response.dto';
import { GetAdminDashboardOverviewHandler } from '../../../application/queries/get-admin-dashboard-overview/get-admin-dashboard-overview.handler';
import { GetAdminDashboardOverviewQuery } from '../../../application/queries/get-admin-dashboard-overview/get-admin-dashboard-overview.query';
import { AdminDashboardTrendResponseDto } from '../../../application/dto/response/admin-trend.response.dto';
import { GetAdminDashboardTrendHandler } from '../../../application/queries/get-admin-dashboard-trend/get-admin-dashboard-trend.handler';
import { GetAdminDashboardTrendQuery } from '../../../application/queries/get-admin-dashboard-trend/get-admin-dashboard-trend.query';
import { ADMIN_PERMISSIONS } from '../../../domain/permissions/admin-permission-code';
import { RequireAdminPermissions } from '../decorators/require-admin-permissions.decorator';
import { AdminPermissionGuard } from '../guards/admin-permission.guard';

@Controller('admin/dashboard')
@UseGuards(AdminPermissionGuard)
export class AdminDashboardController {
  constructor(
    @Inject(ADMIN_TYPES.applications.GetAdminDashboardOverviewHandler)
    private readonly getAdminDashboardOverviewHandler: GetAdminDashboardOverviewHandler,

    @Inject(ADMIN_TYPES.applications.GetAdminDashboardTrendHandler)
    private readonly getAdminDashboardTrendHandler: GetAdminDashboardTrendHandler,
  ) {}

  @Get('overview')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.DASHBOARD_READ)
  @ResponseMessage('Get admin dashboard overview successfully')
  getOverview(): Promise<AdminDashboardOverviewResponseDto> {
    return this.getAdminDashboardOverviewHandler.execute(
      new GetAdminDashboardOverviewQuery(),
    );
  }

  @Get('trends')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.DASHBOARD_READ)
  @ResponseMessage('Get admin dashboard trends successfully')
  getTrends(
    @Query() request: AdminAiPeriodRequestDto,
  ): Promise<AdminDashboardTrendResponseDto> {
    return this.getAdminDashboardTrendHandler.execute(
      new GetAdminDashboardTrendQuery(request.days),
    );
  }
}
