export class AdminUserWorkspaceItemResponseDto {
  workspaceId: string;
  name: string;
  icon: string | null;
  membershipType: 'MEMBER' | 'GUEST';
  roleName: 'OWNER' | 'MEMBER' | null;
  joinedAt: Date;
  lastOpenedAt: Date | null;
  workspaceDeletedAt: Date | null;
}

export class AdminUserWorkspaceListResponseDto {
  items: AdminUserWorkspaceItemResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
