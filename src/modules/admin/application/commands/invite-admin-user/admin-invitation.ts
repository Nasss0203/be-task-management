import * as crypto from 'crypto';
import type { MailService } from 'src/modules/mail/application/services/mail.service';

import type { InvitedAdminUser } from '../../ports/admin-user-writer.port';

export const ADMIN_INVITATION_TTL_MS = 72 * 60 * 60 * 1000;

export interface AdminActivationToken {
  raw: string;
  hash: string;
  expiresAt: Date;
}

export function createAdminActivationToken(
  now: Date = new Date(),
): AdminActivationToken {
  const raw = crypto.randomBytes(32).toString('hex');
  return {
    raw,
    hash: crypto.createHash('sha256').update(raw).digest('hex'),
    expiresAt: new Date(now.getTime() + ADMIN_INVITATION_TTL_MS),
  };
}

export const ADMIN_ACCOUNT_NAME_PATTERN =
  /^(?!.*\.\.)[a-z0-9][a-z0-9.-]{1,48}[a-z0-9]$/;

export function accountNameFromEmail(email: string): string {
  const name = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+/, '')
    .slice(0, 50)
    .replace(/[.-]+$/, '');
  return ADMIN_ACCOUNT_NAME_PATTERN.test(name) ? name : 'admin';
}

export function adminActivationUrl(rawToken: string): string {
  const adminUrl = process.env.ADMIN_CLIENT_URL || 'http://localhost:5173';
  return new URL(`/activate-admin?token=${rawToken}`, adminUrl).toString();
}

export async function sendAdminInvitation(
  mailService: Pick<MailService, 'sendSystemAdminInvitation'>,
  user: InvitedAdminUser,
  rawToken: string,
  onError: (error: unknown) => void,
): Promise<boolean> {
  try {
    await mailService.sendSystemAdminInvitation({
      to: user.contactEmail,
      accountEmail: user.email,
      activationUrl: adminActivationUrl(rawToken),
    });
    return true;
  } catch (error) {
    onError(error);
    return false;
  }
}
