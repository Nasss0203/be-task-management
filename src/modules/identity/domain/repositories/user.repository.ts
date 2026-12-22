import { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import { UserModel } from '../aggregates/user/user.model';
import { SystemRole } from '../enums/system-role.enum';

export interface UserRecord {
  id: string;
  email: string;
  contactEmail: string | null;
  username: string;
  googleId: string | null;
  avatarUrl: string | null;
  passwordHash: string | null;
  isActive: boolean;
  isEmailVerified: boolean;
  emailVerificationToken: string | null;
  emailVerificationExpires: Date | null;
  resetPasswordToken: string | null;
  resetPasswordExpires: Date | null;
  systemRole: SystemRole;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface CreateLocalUserInput {
  email: string;
  username: string;
  passwordHash: string;
  emailVerificationToken: string;
  emailVerificationExpires: Date;
}

export interface SearchUsersOutput {
  id: string;
  username: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface CreateGoogleUserInput {
  email: string;
  username: string;
  googleId: string;
  avatarUrl: string | null;
}

export type InviteUserSuggestionStatus =
  | 'CAN_INVITE'
  | 'GUEST'
  | 'MEMBER'
  | 'PENDING_INVITE';

export interface SearchInviteUsersInput {
  workspaceId: string;
  keyword: string;
  currentUserId: string;
}

export interface SearchInviteUsersOutput {
  user_id: string;
  username: string | null;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  status: InviteUserSuggestionStatus;
}

export interface UserRepository {
  findByEmail(
    email: string,
    context?: PersistenceContext,
  ): Promise<UserRecord | null>;
  findById(
    id: string,
    context?: PersistenceContext,
  ): Promise<UserRecord | null>;
  findByGoogleId(googleId: string): Promise<UserRecord | null>;
  findByEmailOrUsername(
    email: string,
    username: string,
  ): Promise<UserRecord | null>;
  findByEmailAndUsername(
    email: string,
    username: string,
  ): Promise<UserRecord | null>;
  findByEmailVerificationToken(token: string): Promise<UserRecord | null>;
  findByResetPasswordToken(token: string): Promise<UserRecord | null>;
  findProfileById(id: string): Promise<UserRecord | null>;
  createLocalUser(
    input: CreateLocalUserInput,
    context?: PersistenceContext,
  ): Promise<UserRecord>;
  createGoogleUser(
    input: CreateGoogleUserInput,
    context?: PersistenceContext,
  ): Promise<UserRecord>;
  save(user: UserRecord, context?: PersistenceContext): Promise<UserRecord>;

  findUserByUsername(username: string): Promise<UserModel | null>;
  findUserByEmail(email: string): Promise<UserModel | null>;
  findUserById(id: string): Promise<UserModel | null>;
  searchUsers(
    keyword: string,
    context?: PersistenceContext,
  ): Promise<SearchUsersOutput[]>;
  searchInviteUsers(
    input: SearchInviteUsersInput,
    context?: PersistenceContext,
  ): Promise<SearchInviteUsersOutput[]>;
}
