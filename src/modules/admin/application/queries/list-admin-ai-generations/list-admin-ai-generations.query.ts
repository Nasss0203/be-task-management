import type { AiGenerationStatus } from 'src/modules/ai_assistant/domain/enums/ai-generation-status.enum';

import type { AdminAiPeriodDays } from '../../ports/admin-ai-reader.port';

export class ListAdminAiGenerationsQuery {
  constructor(
    public readonly days: AdminAiPeriodDays,
    public readonly page: number,
    public readonly limit: number,
    public readonly status?: AiGenerationStatus,
    public readonly capability?: string,
    public readonly workspaceId?: string,
  ) {}
}
