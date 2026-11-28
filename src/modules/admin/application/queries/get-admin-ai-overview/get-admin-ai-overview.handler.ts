import { Inject, Injectable } from '@nestjs/common';

import { AiGenerationStatus } from 'src/modules/ai_assistant/domain/enums/ai-generation-status.enum';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminAiOverviewResponseDto } from '../../dto/response/admin-ai-overview.response.dto';
import type {
  AdminAiReader,
  AdminAiStatusCount,
} from '../../ports/admin-ai-reader.port';
import { adminAiPeriodStart } from './admin-ai-period';
import { GetAdminAiOverviewQuery } from './get-admin-ai-overview.query';

const SUCCEEDED_STATUSES: readonly string[] = [
  AiGenerationStatus.COMPLETED,
  AiGenerationStatus.APPLIED,
  AiGenerationStatus.DISCARDED,
];

function countOf(
  rows: AdminAiStatusCount[],
  statuses: readonly string[],
): number {
  return rows
    .filter((row) => statuses.includes(row.status))
    .reduce((sum, row) => sum + row.count, 0);
}

@Injectable()
export class GetAdminAiOverviewHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.AiReader)
    private readonly aiReader: AdminAiReader,
  ) {}

  async execute(
    query: GetAdminAiOverviewQuery,
  ): Promise<AdminAiOverviewResponseDto> {
    const since = adminAiPeriodStart(query.days, new Date());
    const data = await this.aiReader.getOverview(since);
    const byStatus = data.generationsByStatus;

    const total = byStatus.reduce((sum, row) => sum + row.count, 0);
    const processing = countOf(byStatus, [AiGenerationStatus.PROCESSING]);
    const succeeded = countOf(byStatus, SUCCEEDED_STATUSES);
    const finished = total - processing;

    return {
      days: query.days,
      since,
      generations: {
        total,
        failed: countOf(byStatus, [AiGenerationStatus.FAILED]),
        processing,
        succeeded,
        successRate: finished === 0 ? null : succeeded / finished,
        byStatus,
      },
      tokens: data.tokens,
      cost: { tracked: data.costs.length > 0, totals: data.costs },
      byDay: data.byDay,
      byCapability: data.byCapability,
      byModel: data.byModel,
      topWorkspaces: data.topWorkspaces,
      topErrors: data.topErrors,
      askEvents: data.askEvents,
    };
  }
}
