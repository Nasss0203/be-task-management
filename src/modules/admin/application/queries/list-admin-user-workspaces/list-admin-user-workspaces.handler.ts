import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminUserWorkspaceListResponseDto } from '../../dto/response/admin-user-workspace-list.response.dto';
import type { AdminUserReader } from '../../ports/admin-user-reader.port';
import { ListAdminUserWorkspacesQuery } from './list-admin-user-workspaces.query';

@Injectable()
export class ListAdminUserWorkspacesHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.UserReader)
    private readonly adminUserReader: AdminUserReader,
  ) {}

  async execute(
    query: ListAdminUserWorkspacesQuery,
  ): Promise<AdminUserWorkspaceListResponseDto> {
    const user = await this.adminUserReader.findUserById(query.userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const result = await this.adminUserReader.listUserWorkspaces({
      userId: query.userId,
      page: query.page,
      limit: query.limit,
    });

    return {
      items: result.items,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: Math.ceil(result.total / result.limit),
    };
  }
}
