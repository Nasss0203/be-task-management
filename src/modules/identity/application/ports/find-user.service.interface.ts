import { SystemRole } from 'src/modules/identity/identity.types';
import { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';

import { UserModel } from '../../domain/aggregates/user/user.model';
import { SearchUsersOutput } from '../../domain/repositories/user.repository';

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

  searchUsers(
    keyword: string,
    context?: PersistenceContext,
  ): Promise<SearchUsersOutput[]>;

  searchInviteUsers(
    input: SearchInviteUsersServiceInput,
  ): Promise<SearchInviteUsersServiceOutput[]>;
}
