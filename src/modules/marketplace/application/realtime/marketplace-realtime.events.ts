import type { RealtimeEvent } from 'src/shared/application/ports/realtime-publisher.port';

export const TEMPLATE_PURCHASED = 'template.purchased';

export const templatePurchased = (templateId: string): RealtimeEvent => ({
  type: TEMPLATE_PURCHASED,
  payload: { templateId },
});
