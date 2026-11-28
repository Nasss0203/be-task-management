import type { AdminAiPeriodDays } from '../../ports/admin-ai-reader.port';

export function adminAiPeriodStart(days: AdminAiPeriodDays, now: Date): Date {
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - (days - 1),
    ),
  );
}
