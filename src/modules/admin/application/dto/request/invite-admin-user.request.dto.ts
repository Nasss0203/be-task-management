import { Transform } from 'class-transformer';
import { IsEmail, IsIn, MaxLength } from 'class-validator';
import { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';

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

  @IsIn(INVITABLE_SYSTEM_ROLES)
  systemRole: SystemRole;
}
