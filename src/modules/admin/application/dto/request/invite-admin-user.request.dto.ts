import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';

import { ADMIN_ACCOUNT_NAME_PATTERN } from '../../commands/invite-admin-user/admin-invitation';

export const INVITABLE_SYSTEM_ROLES = [
  SystemRole.SYSTEM_ADMIN,
  SystemRole.SUPER_ADMIN,
] as const;

export class InviteAdminUserRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  email: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @Matches(ADMIN_ACCOUNT_NAME_PATTERN, {
    message:
      'Account name must be 3-50 characters: lowercase letters, digits, "." and "-"',
  })
  accountName?: string;

  @IsIn(INVITABLE_SYSTEM_ROLES)
  systemRole: SystemRole;
}
