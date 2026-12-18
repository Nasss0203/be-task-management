import type { SystemRole } from 'src/modules/identity/domain/enums/system-role.enum';

export class AdminInvitationResponseDto {
  id: string;
  email: string;
  username: string;
  systemRole: SystemRole;
  activationExpiresAt: Date;
  invitationSent: boolean;
}
