import { Inject, Injectable } from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminAiGenerationListResponseDto } from '../../dto/response/admin-ai-generation-list.response.dto';
import type { AdminAiReader } from '../../ports/admin-ai-reader.port';
import { adminAiPeriodStart } from '../get-admin-ai-overview/admin-ai-period';
import { ListAdminAiGenerationsQuery } from './list-admin-ai-generations.query';

@Injectable()
export class ListAdminAiGenerationsHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.AiReader)
    private readonly aiReader: AdminAiReader,
  ) {}

  async execute(
    query: ListAdminAiGenerationsQuery,
  ): Promise<AdminAiGenerationListResponseDto> {
    const since = adminAiPeriodStart(query.days, new Date());
    const result = await this.aiReader.listGenerations({
      since,
      page: query.page,
      limit: query.limit,
      status: query.status,
      capability: query.capability,
      workspaceId: query.workspaceId,
    });

    return {
      items: result.items,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages:
        result.total === 0 ? 0 : Math.ceil(result.total / result.limit),
      since,
    };
  }
}
