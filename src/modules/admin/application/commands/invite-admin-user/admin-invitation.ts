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

export function usernameFromEmail(email: string): string {
  const base = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '')
    .slice(0, 80);
  return base.length >= 2 ? base : 'admin';
}

export function adminActivationUrl(rawToken: string): string {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  return `${frontendUrl}/activate-admin?token=${rawToken}`;
}

export async function sendAdminInvitation(
  mailService: Pick<MailService, 'sendSystemAdminInvitation'>,
  user: InvitedAdminUser,
  rawToken: string,
  onError: (error: unknown) => void,
): Promise<boolean> {
  try {
    await mailService.sendSystemAdminInvitation({
      to: user.email,
      accountEmail: user.email,
      activationUrl: adminActivationUrl(rawToken),
    });
    return true;
  } catch (error) {
    onError(error);
    return false;
  }
}
