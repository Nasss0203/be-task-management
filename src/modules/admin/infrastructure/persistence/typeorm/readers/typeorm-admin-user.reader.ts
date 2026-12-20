import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  AdminUserDetail,
  AdminUserReader,
  AdminUserSummary,
  ListAdminUserWorkspacesInput,
  ListAdminUserWorkspacesResult,
  ListAdminUsersInput,
  ListAdminUsersResult,
} from '../../../../application/ports/admin-user-reader.port';

@Injectable()
export class TypeOrmAdminUserReader implements AdminUserReader {
  constructor(private readonly dataSource: DataSource) {}

  async listUsers(input: ListAdminUsersInput): Promise<ListAdminUsersResult> {
    const page = Number.isFinite(input.page)
      ? Math.max(1, Math.floor(input.page))
      : 1;

    const limit = Number.isFinite(input.limit)
      ? Math.min(100, Math.max(1, Math.floor(input.limit)))
      : 20;

    const search = input.search?.trim();

    const baseQuery = this.dataSource
      .createQueryBuilder()
      .from('users', 'u')
      .where('u.deleted_at IS NULL');

    if (search) {
      baseQuery.andWhere(
        '(u.email ILIKE :search OR u.username ILIKE :search)',
        {
          search: `%${search}%`,
        },
      );
    }

    if (input.isActive !== undefined) {
      baseQuery.andWhere('u.is_active = :isActive', {
        isActive: input.isActive,
      });
    }

    if (input.systemRole) {
      baseQuery.andWhere('u.system_role = :systemRole', {
        systemRole: input.systemRole,
      });
    }

    const rowsQuery = baseQuery
      .clone()
      .select([
        'u.id AS "id"',
        'u.email AS "email"',
        'u.contact_email AS "contactEmail"',
        'u.username AS "username"',
        'u.system_role AS "systemRole"',
        'u.is_active AS "isActive"',
        'u.is_email_verified AS "isEmailVerified"',
        'u.created_at AS "createdAt"',
      ])
      .orderBy('u.created_at', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit);

    const countQuery = baseQuery.clone().select('COUNT(*)', 'total');

    const [rows, countRow] = await Promise.all([
      rowsQuery.getRawMany<AdminUserSummary>(),
      countQuery.getRawOne<{ total: string }>(),
    ]);

    return {
      items: rows.map((row) => ({
        ...row,
        createdAt: new Date(row.createdAt),
      })),
      total: Number(countRow?.total ?? 0),
      page,
      limit,
    };
  }
  async findUserById(userId: string): Promise<AdminUserDetail | null> {
    const row = await this.dataSource
      .createQueryBuilder()
      .from('users', 'u')
      .select([
        'u.id AS "id"',
        'u.email AS "email"',
        'u.contact_email AS "contactEmail"',
        'u.username AS "username"',
        'u.avatar_url AS "avatarUrl"',
        'u.system_role AS "systemRole"',
        'u.is_active AS "isActive"',
        'u.is_email_verified AS "isEmailVerified"',
        'u.created_at AS "createdAt"',
        'u.updated_at AS "updatedAt"',
      ])
      .where('u.id = :userId', { userId })
      .andWhere('u.deleted_at IS NULL')
      .getRawOne<AdminUserDetail>();

    if (!row) {
      return null;
    }

    return {
      ...row,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    };
  }

  async listUserWorkspaces(
    input: ListAdminUserWorkspacesInput,
  ): Promise<ListAdminUserWorkspacesResult> {
    const page = Number.isFinite(input.page)
      ? Math.max(1, Math.floor(input.page))
      : 1;

    const limit = Number.isFinite(input.limit)
      ? Math.min(100, Math.max(1, Math.floor(input.limit)))
      : 20;

    const offset = (page - 1) * limit;

    const rows = await this.dataSource.query<AdminUserWorkspaceRawRow[]>(
      `
        SELECT
          w.id AS "workspaceId",
          w.name AS "name",
          w.icon AS "icon",
          member.membership_type AS "membershipType",
          member.role_name AS "roleName",
          member.joined_at AS "joinedAt",
          member.last_opened_at AS "lastOpenedAt",
          w.deleted_at AS "workspaceDeletedAt"
        FROM workspace_members member
        INNER JOIN workspaces w
          ON w.id = member.workspace_id
        WHERE member.user_id = $1
        ORDER BY
          CASE WHEN w.deleted_at IS NULL THEN 0 ELSE 1 END,
          CASE WHEN member.role_name = 'OWNER' THEN 0 ELSE 1 END,
          member.joined_at DESC
        LIMIT $2
        OFFSET $3
      `,
      [input.userId, limit, offset],
    );

    const countRows = await this.dataSource.query<Array<{ total: string }>>(
      `
        SELECT COUNT(*) AS total
        FROM workspace_members member
        INNER JOIN workspaces w
          ON w.id = member.workspace_id
        WHERE member.user_id = $1
      `,
      [input.userId],
    );

    return {
      items: rows.map((row) => ({
        workspaceId: row.workspaceId,
        name: row.name,
        icon: row.icon,
        membershipType: row.membershipType,
        roleName: row.roleName,
        joinedAt: new Date(row.joinedAt),
        lastOpenedAt: row.lastOpenedAt ? new Date(row.lastOpenedAt) : null,
        workspaceDeletedAt: row.workspaceDeletedAt
          ? new Date(row.workspaceDeletedAt)
          : null,
      })),
      total: Number(countRows[0]?.total ?? 0),
      page,
      limit,
    };
  }
}

interface AdminUserWorkspaceRawRow {
  workspaceId: string;
  name: string;
  icon: string | null;
  membershipType: 'MEMBER' | 'GUEST';
  roleName: 'OWNER' | 'MEMBER' | null;
  joinedAt: Date | string;
  lastOpenedAt: Date | string | null;
  workspaceDeletedAt: Date | string | null;
}
