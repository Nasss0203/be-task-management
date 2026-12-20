import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { InviteAdminUserCommand } from '../../../application/commands/invite-admin-user/invite-admin-user.command';
import { InviteAdminUserHandler } from '../../../application/commands/invite-admin-user/invite-admin-user.handler';
import { ResendAdminInvitationCommand } from '../../../application/commands/resend-admin-invitation/resend-admin-invitation.command';
import { ResendAdminInvitationHandler } from '../../../application/commands/resend-admin-invitation/resend-admin-invitation.handler';
import { InviteAdminUserRequestDto } from '../../../application/dto/request/invite-admin-user.request.dto';
import { AdminInvitationResponseDto } from '../../../application/dto/response/admin-invitation.response.dto';
import { RevokeAdminUserSessionsCommand } from '../../../application/commands/revoke-admin-session/revoke-admin-session.command';
import { RevokeAdminUserSessionsHandler } from '../../../application/commands/revoke-admin-session/revoke-admin-session.handler';
import { UpdateAdminUserRoleCommand } from '../../../application/commands/update-admin-user-role/update-admin-user-role.command';
import { UpdateAdminUserRoleHandler } from '../../../application/commands/update-admin-user-role/update-admin-user-role.handler';
import { UpdateAdminUserStatusCommand } from '../../../application/commands/update-admin-user-status/update-admin-user-status.command';
import { UpdateAdminUserStatusHandler } from '../../../application/commands/update-admin-user-status/update-admin-user-status.handler';
import { ListAdminLoginAttemptsRequestDto } from '../../../application/dto/request/list-admin-login-attempts.request.dto';
import { ListAdminUserWorkspacesRequestDto } from '../../../application/dto/request/list-admin-user-workspaces.request.dto';
import { ListAdminUsersRequestDto } from '../../../application/dto/request/list-admin-users.request.dto';
import { UpdateAdminUserRoleRequestDto } from '../../../application/dto/request/update-admin-user-role.request.dto';
import { UpdateAdminUserStatusRequestDto } from '../../../application/dto/request/update-admin-user-status.request.dto';
import { AdminLoginAttemptListResponseDto } from '../../../application/dto/response/admin-login-attempt-list.response.dto';
import { AdminUserDetailResponseDto } from '../../../application/dto/response/admin-user-detail.response.dto';
import { AdminUserListResponseDto } from '../../../application/dto/response/admin-user-list.response.dto';
import { AdminUserRoleResponseDto } from '../../../application/dto/response/admin-user-role.response.dto';
import { AdminUserStatusResponseDto } from '../../../application/dto/response/admin-user-status.response.dto';
import { AdminUserWorkspaceListResponseDto } from '../../../application/dto/response/admin-user-workspace-list.response.dto';
import type { AdminUserIpHistory } from '../../../application/ports/admin-session-reader.port';
import type { RevokedAdminUserSessions } from '../../../application/ports/admin-session-writer.port';
import { GetAdminUserIpHistoryHandler } from '../../../application/queries/get-admin-user-ip-history/get-admin-user-ip-history.handler';
import { GetAdminUserIpHistoryQuery } from '../../../application/queries/get-admin-user-ip-history/get-admin-user-ip-history.query';
import { GetAdminUserHandler } from '../../../application/queries/get-admin-user/get-admin-user.handler';
import { GetAdminUserQuery } from '../../../application/queries/get-admin-user/get-admin-user.query';
import { ListAdminLoginAttemptsHandler } from '../../../application/queries/list-admin-login-attempts/list-admin-login-attempts.handler';
import { ListAdminLoginAttemptsQuery } from '../../../application/queries/list-admin-login-attempts/list-admin-login-attempts.query';
import { ListAdminUserWorkspacesHandler } from '../../../application/queries/list-admin-user-workspaces/list-admin-user-workspaces.handler';
import { ListAdminUserWorkspacesQuery } from '../../../application/queries/list-admin-user-workspaces/list-admin-user-workspaces.query';
import { ListAdminUsersHandler } from '../../../application/queries/list-admin-users/list-admin-users.handler';
import { ListAdminUsersQuery } from '../../../application/queries/list-admin-users/list-admin-users.query';
import { ADMIN_PERMISSIONS } from '../../../domain/permissions/admin-permission-code';
import { RequireAdminPermissions } from '../decorators/require-admin-permissions.decorator';
import { AdminPermissionGuard } from '../guards/admin-permission.guard';
import { adminRequestClientOf } from '../admin-request-client';

@Controller('admin/users')
@UseGuards(AdminPermissionGuard)
export class AdminUsersController {
  constructor(
    @Inject(ADMIN_TYPES.applications.GetAdminUserHandler)
    private readonly getAdminUserHandler: GetAdminUserHandler,

    @Inject(ADMIN_TYPES.applications.ListAdminUsersHandler)
    private readonly listAdminUsersHandler: ListAdminUsersHandler,

    @Inject(ADMIN_TYPES.applications.UpdateAdminUserStatusHandler)
    private readonly updateAdminUserStatusHandler: UpdateAdminUserStatusHandler,
    @Inject(ADMIN_TYPES.applications.UpdateAdminUserRoleHandler)
    private readonly updateAdminUserRoleHandler: UpdateAdminUserRoleHandler,

    @Inject(ADMIN_TYPES.applications.InviteAdminUserHandler)
    private readonly inviteAdminUserHandler: InviteAdminUserHandler,

    @Inject(ADMIN_TYPES.applications.ResendAdminInvitationHandler)
    private readonly resendAdminInvitationHandler: ResendAdminInvitationHandler,

    @Inject(ADMIN_TYPES.applications.RevokeAdminUserSessionsHandler)
    private readonly revokeUserSessionsHandler: RevokeAdminUserSessionsHandler,

    @Inject(ADMIN_TYPES.applications.GetAdminUserIpHistoryHandler)
    private readonly getUserIpHistoryHandler: GetAdminUserIpHistoryHandler,

    @Inject(ADMIN_TYPES.applications.ListAdminLoginAttemptsHandler)
    private readonly listLoginAttemptsHandler: ListAdminLoginAttemptsHandler,

    @Inject(ADMIN_TYPES.applications.ListAdminUserWorkspacesHandler)
    private readonly listUserWorkspacesHandler: ListAdminUserWorkspacesHandler,
  ) {}

  @Get()
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.USERS_READ)
  @ResponseMessage('Get admin users successfully')
  listUsers(
    @Query() query: ListAdminUsersRequestDto,
  ): Promise<AdminUserListResponseDto> {
    return this.listAdminUsersHandler.execute(
      new ListAdminUsersQuery(
        query.page,
        query.limit,
        query.search,
        query.isActive,
        query.systemRole,
      ),
    );
  }

  @Get(':userId')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.USERS_READ)
  @ResponseMessage('Get admin user successfully')
  getUser(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<AdminUserDetailResponseDto> {
    return this.getAdminUserHandler.execute(new GetAdminUserQuery(userId));
  }

  @Get(':userId/workspaces')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.USERS_READ)
  @ResponseMessage('Get admin user workspaces successfully')
  listUserWorkspaces(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Query() request: ListAdminUserWorkspacesRequestDto,
  ): Promise<AdminUserWorkspaceListResponseDto> {
    return this.listUserWorkspacesHandler.execute(
      new ListAdminUserWorkspacesQuery(userId, request.page, request.limit),
    );
  }

  @Get(':userId/ip-history')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.AUDIT_READ)
  @ResponseMessage('Get admin user IP history successfully')
  getUserIpHistory(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<AdminUserIpHistory> {
    return this.getUserIpHistoryHandler.execute(
      new GetAdminUserIpHistoryQuery(userId),
    );
  }

  @Get(':userId/login-attempts')
  @AdminRateLimit()
  @RequireSystemRoles(SystemRole.SYSTEM_ADMIN, SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.AUDIT_READ)
  @ResponseMessage('Get admin user login attempts successfully')
  listUserLoginAttempts(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Query() request: ListAdminLoginAttemptsRequestDto,
  ): Promise<AdminLoginAttemptListResponseDto> {
    return this.listLoginAttemptsHandler.execute(
      new ListAdminLoginAttemptsQuery(
        request.page,
        request.limit,
        request.result,
        request.method,
        request.search,
        userId,
      ),
    );
  }

  @Patch(':userId/status')
  @StrictWriteRateLimit()
  @RequireSystemRoles(SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.USERS_STATUS_UPDATE)
  @ResponseMessage('Update admin user status successfully')
  updateUserStatus(
    @Auth() actor: IUserJwtPayload,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateAdminUserStatusRequestDto,
    @Req() req: Request,
  ): Promise<AdminUserStatusResponseDto> {
    return this.updateAdminUserStatusHandler.execute(
      new UpdateAdminUserStatusCommand(
        actor.id,
        userId,
        dto.isActive,
        adminRequestClientOf(req),
      ),
    );
  }

  @Post('invitations')
  @StrictWriteRateLimit()
  @RequireSystemRoles(SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.USERS_ROLE_UPDATE)
  @ResponseMessage('Invite administrator successfully')
  inviteAdmin(
    @Auth() actor: IUserJwtPayload,
    @Body() dto: InviteAdminUserRequestDto,
    @Req() req: Request,
  ): Promise<AdminInvitationResponseDto> {
    return this.inviteAdminUserHandler.execute(
      new InviteAdminUserCommand(
        actor.id,
        dto.email,
        dto.accountName,
        dto.systemRole,
        adminRequestClientOf(req),
      ),
    );
  }

  @Post(':userId/invitations/resend')
  @StrictWriteRateLimit()
  @RequireSystemRoles(SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.USERS_ROLE_UPDATE)
  @ResponseMessage('Resend administrator invitation successfully')
  resendAdminInvitation(
    @Auth() actor: IUserJwtPayload,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: Request,
  ): Promise<AdminInvitationResponseDto> {
    return this.resendAdminInvitationHandler.execute(
      new ResendAdminInvitationCommand(
        actor.id,
        userId,
        adminRequestClientOf(req),
      ),
    );
  }

  @Patch(':userId/role')
  @StrictWriteRateLimit()
  @RequireSystemRoles(SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.USERS_ROLE_UPDATE)
  @ResponseMessage('Update admin user role successfully')
  updateUserRole(
    @Auth() actor: IUserJwtPayload,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateAdminUserRoleRequestDto,
    @Req() req: Request,
  ): Promise<AdminUserRoleResponseDto> {
    return this.updateAdminUserRoleHandler.execute(
      new UpdateAdminUserRoleCommand(
        actor.id,
        userId,
        dto.systemRole,
        adminRequestClientOf(req),
      ),
    );
  }

  @Post(':userId/sessions/revoke')
  @StrictWriteRateLimit()
  @RequireSystemRoles(SystemRole.SUPER_ADMIN)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.SESSIONS_REVOKE)
  @ResponseMessage('Revoke user sessions successfully')
  revokeUserSessions(
    @Auth() actor: IUserJwtPayload,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: Request,
  ): Promise<RevokedAdminUserSessions> {
    return this.revokeUserSessionsHandler.execute(
      new RevokeAdminUserSessionsCommand(
        actor.id,
        userId,
        adminRequestClientOf(req),
      ),
    );
  }
}
