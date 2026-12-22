import { SystemRole } from 'src/modules/identity/identity.types';

import { UserModel } from '../../domain/aggregates/user/user.model';

export type InviteUserSuggestionStatus =
  | 'CAN_INVITE'
  | 'GUEST'
  | 'MEMBER'
  | 'PENDING_INVITE';

export interface SearchInviteUsersServiceInput {
  workspaceId: string;
  keyword: string;
  currentUserId: string;
}

export interface SearchInviteUsersServiceOutput {
  user_id: string;
  username: string | null;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  status: InviteUserSuggestionStatus;
}

export interface FindUserService {
  findUserByUsername(username: string): Promise<UserModel | null>;

  findUserByEmail(email: string): Promise<UserModel | null>;

  findUserById(id: string): Promise<UserModel | null>;

  findSystemRoleById(id: string): Promise<SystemRole | null>;

  searchInviteUsers(
    input: SearchInviteUsersServiceInput,
  ): Promise<SearchInviteUsersServiceOutput[]>;
}
