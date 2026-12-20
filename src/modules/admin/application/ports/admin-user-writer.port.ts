import type { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';

import type { AdminActionActor } from '../../domain/audit/admin-action';

export interface UpdateAdminUserStatusInput {
  userId: string;
  isActive: boolean;
  actor: AdminActionActor;
}

export interface UpdateAdminUserStatusResult {
  id: string;
  isActive: boolean;
  updatedAt: Date;
}

export interface UpdateAdminUserRoleInput {
  userId: string;
  systemRole: SystemRole;
  actor: AdminActionActor;
}

export interface UpdateAdminUserRoleResult {
  id: string;
  systemRole: SystemRole;
  updatedAt: Date;
}

export interface InviteAdminUserInput {
  contactEmail: string;
  accountName: string;
  accountDomain: string;
  isAccountNameGenerated: boolean;
  systemRole: SystemRole;
  activationTokenHash: string;
  activationExpiresAt: Date;
  actor: AdminActionActor;
}

export interface InvitedAdminUser {
  id: string;
  email: string;
  contactEmail: string;
  username: string;
  systemRole: SystemRole;
  activationExpiresAt: Date;
}

export type InviteAdminUserResult =
  | { status: 'INVITED'; user: InvitedAdminUser }
  | { status: 'EMAIL_TAKEN' };

export interface RenewAdminInvitationInput {
  userId: string;
  activationTokenHash: string;
  activationExpiresAt: Date;
  actor: AdminActionActor;
}

export type RenewAdminInvitationResult =
  | { status: 'RENEWED'; user: InvitedAdminUser }
  | { status: 'NOT_FOUND' }
  | { status: 'NOT_PENDING' };

export interface AdminUserWriter {
  updateUserStatus(
    input: UpdateAdminUserStatusInput,
  ): Promise<UpdateAdminUserStatusResult | null>;

  updateUserRole(
    input: UpdateAdminUserRoleInput,
  ): Promise<UpdateAdminUserRoleResult | null>;

  inviteAdmin(input: InviteAdminUserInput): Promise<InviteAdminUserResult>;

  renewAdminInvitation(
    input: RenewAdminInvitationInput,
  ): Promise<RenewAdminInvitationResult>;
}
