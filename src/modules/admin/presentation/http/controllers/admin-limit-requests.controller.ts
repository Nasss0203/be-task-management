import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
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
import { ApproveAdminLimitRequestCommand } from '../../../application/commands/approve-admin-limit-request/approve-admin-limit-request.command';
import { ApproveAdminLimitRequestHandler } from '../../../application/commands/approve-admin-limit-request/approve-admin-limit-request.handler';
import { RejectAdminLimitRequestCommand } from '../../../application/commands/reject-admin-limit-request/reject-admin-limit-request.command';
import { RejectAdminLimitRequestHandler } from '../../../application/commands/reject-admin-limit-request/reject-admin-limit-request.handler';
import { RevokeAdminLimitRequestCommand } from '../../../application/commands/revoke-admin-limit-request/revoke-admin-limit-request.command';
import { RevokeAdminLimitRequestHandler } from '../../../application/commands/revoke-admin-limit-request/revoke-admin-limit-request.handler';
import { ApproveAdminLimitRequestRequestDto } from '../../../application/dto/request/approve-admin-limit-request.request.dto';
import { ListAdminLimitRequestsRequestDto } from '../../../application/dto/request/list-admin-limit-requests.request.dto';
import { RejectAdminLimitRequestRequestDto } from '../../../application/dto/request/reject-admin-limit-request.request.dto';
import { RevokeAdminLimitRequestRequestDto } from '../../../application/dto/request/revoke-admin-limit-request.request.dto';
import type { AdminLimitRequestItem } from '../../../application/ports/admin-limit-request-store.port';
import { ListAdminLimitRequestsHandler } from '../../../application/queries/list-admin-limit-requests/list-admin-limit-requests.handler';
import { ListAdminLimitRequestsQuery } from '../../../application/queries/list-admin-limit-requests/list-admin-limit-requests.query';
import { ADMIN_PERMISSIONS } from '../../../domain/permissions/admin-permission-code';
import { RequireAdminPermissions } from '../decorators/require-admin-permissions.decorator';
import { AdminPermissionGuard } from '../guards/admin-permission.guard';
import { adminRequestClientOf } from '../admin-request-client';

@Controller('admin/limit-requests')
@UseGuards(AdminPermissionGuard)
export class AdminLimitRequestsController {
  constructor(
    @Inject(ADMIN_TYPES.applications.ListAdminLimitRequestsHandler)
    private readonly listHandler: ListAdminLimitRequestsHandler,

    @Inject(ADMIN_TYPES.applications.ApproveAdminLimitRequestHandler)
    private readonly approveHandler: ApproveAdminLimitRequestHandler,

    @Inject(ADMIN_TYPES.applications.RejectAdminLimitRequestHandler)
    private readonly rejectHandler: RejectAdminLimitRequestHandler,

    @Inject(ADMIN_TYPES.applications.RevokeAdminLimitRequestHandler)
    private readonly revokeHandler: RevokeAdminLimitRequestHandler,
  ) {}

  @Get()
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.BILLING_READ)
  @ResponseMessage('Get limit requests successfully')
  list(
    @Query() request: ListAdminLimitRequestsRequestDto,
  ): Promise<AdminLimitRequestItem[]> {
    return this.listHandler.execute(
      new ListAdminLimitRequestsQuery(request.status),
    );
  }

  @Post(':requestId/approve')
  @HttpCode(200)
  @StrictWriteRateLimit()
  @RequireSystemRoles(SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.BILLING_UPDATE)
  @ResponseMessage('Approve limit request successfully')
  approve(
    @Auth() actor: IUserJwtPayload,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: ApproveAdminLimitRequestRequestDto,
    @Req() req: Request,
  ): Promise<AdminLimitRequestItem> {
    return this.approveHandler.execute(
      new ApproveAdminLimitRequestCommand(
        actor.id,
        requestId,
        dto.grantedAmount,
        adminRequestClientOf(req),
      ),
    );
  }

  @Post(':requestId/reject')
  @HttpCode(200)
  @StrictWriteRateLimit()
  @RequireSystemRoles(SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.BILLING_UPDATE)
  @ResponseMessage('Reject limit request successfully')
  reject(
    @Auth() actor: IUserJwtPayload,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: RejectAdminLimitRequestRequestDto,
    @Req() req: Request,
  ): Promise<AdminLimitRequestItem> {
    return this.rejectHandler.execute(
      new RejectAdminLimitRequestCommand(
        actor.id,
        requestId,
        dto.reason,
        adminRequestClientOf(req),
      ),
    );
  }

  @Post(':requestId/revoke')
  @HttpCode(200)
  @StrictWriteRateLimit()
  @RequireSystemRoles(SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.BILLING_UPDATE)
  @ResponseMessage('Revoke limit grant successfully')
  revoke(
    @Auth() actor: IUserJwtPayload,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: RevokeAdminLimitRequestRequestDto,
    @Req() req: Request,
  ): Promise<AdminLimitRequestItem> {
    return this.revokeHandler.execute(
      new RevokeAdminLimitRequestCommand(
        actor.id,
        requestId,
        dto.reason,
        adminRequestClientOf(req),
      ),
    );
  }
}
