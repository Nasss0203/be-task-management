import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';

import { AdminRateLimit } from 'src/common/decorator/rate-limit.decorator';
import { RequireSystemRoles } from 'src/common/decorator/require-system-roles.decorator';
import { ResponseMessage } from 'src/common/decorator/response-message.decorator';
import { SystemRole } from 'src/modules/identity/identity.types';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminAiPeriodRequestDto } from '../../../application/dto/request/admin-ai-period.request.dto';
import { ListAdminAiGenerationsRequestDto } from '../../../application/dto/request/list-admin-ai-generations.request.dto';
import { AdminAiGenerationListResponseDto } from '../../../application/dto/response/admin-ai-generation-list.response.dto';
import { AdminAiOverviewResponseDto } from '../../../application/dto/response/admin-ai-overview.response.dto';
import { GetAdminAiOverviewHandler } from '../../../application/queries/get-admin-ai-overview/get-admin-ai-overview.handler';
import { GetAdminAiOverviewQuery } from '../../../application/queries/get-admin-ai-overview/get-admin-ai-overview.query';
import { ListAdminAiGenerationsHandler } from '../../../application/queries/list-admin-ai-generations/list-admin-ai-generations.handler';
import { ListAdminAiGenerationsQuery } from '../../../application/queries/list-admin-ai-generations/list-admin-ai-generations.query';
import { ADMIN_PERMISSIONS } from '../../../domain/permissions/admin-permission-code';
import { RequireAdminPermissions } from '../decorators/require-admin-permissions.decorator';
import { AdminPermissionGuard } from '../guards/admin-permission.guard';

@Controller('admin/ai')
@UseGuards(AdminPermissionGuard)
export class AdminAiController {
  constructor(
    @Inject(ADMIN_TYPES.applications.GetAdminAiOverviewHandler)
    private readonly getOverviewHandler: GetAdminAiOverviewHandler,

    @Inject(ADMIN_TYPES.applications.ListAdminAiGenerationsHandler)
    private readonly listGenerationsHandler: ListAdminAiGenerationsHandler,
  ) {}

  @Get('overview')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.AI_READ)
  @ResponseMessage('Get AI overview successfully')
  getOverview(
    @Query() request: AdminAiPeriodRequestDto,
  ): Promise<AdminAiOverviewResponseDto> {
    return this.getOverviewHandler.execute(
      new GetAdminAiOverviewQuery(request.days),
    );
  }

  @Get('generations')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.AI_READ)
  @ResponseMessage('Get AI generations successfully')
  listGenerations(
    @Query() request: ListAdminAiGenerationsRequestDto,
  ): Promise<AdminAiGenerationListResponseDto> {
    return this.listGenerationsHandler.execute(
      new ListAdminAiGenerationsQuery(
        request.days,
        request.page,
        request.limit,
        request.status,
        request.capability,
        request.workspaceId,
      ),
    );
  }
}
