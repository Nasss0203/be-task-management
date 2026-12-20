import { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';

export interface ListAdminUsersInput {
  page: number;
  limit: number;
  search?: string;
  isActive?: boolean;
  systemRole?: SystemRole;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  contactEmail: string | null;
  username: string;
  systemRole: SystemRole;
  isActive: boolean;
  isEmailVerified: boolean;
  createdAt: Date;
}

export interface AdminUserDetail extends AdminUserSummary {
  avatarUrl: string | null;
  updatedAt: Date;
}

export interface ListAdminUsersResult {
  items: AdminUserSummary[];
  total: number;
  page: number;
  limit: number;
}

export interface ListAdminUserWorkspacesInput {
  userId: string;
  page: number;
  limit: number;
}

export interface AdminUserWorkspaceItem {
  workspaceId: string;
  name: string;
  icon: string | null;
  membershipType: 'MEMBER' | 'GUEST';
  roleName: 'OWNER' | 'MEMBER' | null;
  joinedAt: Date;
  lastOpenedAt: Date | null;
  workspaceDeletedAt: Date | null;
}

export interface ListAdminUserWorkspacesResult {
  items: AdminUserWorkspaceItem[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminUserReader {
  listUsers(input: ListAdminUsersInput): Promise<ListAdminUsersResult>;

  findUserById(userId: string): Promise<AdminUserDetail | null>;

  listUserWorkspaces(
    input: ListAdminUserWorkspacesInput,
  ): Promise<ListAdminUserWorkspacesResult>;
}
