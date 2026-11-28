import type {
  AdminAiCapabilityCount,
  AdminAiCostTotal,
  AdminAiDayCount,
  AdminAiErrorCount,
  AdminAiModelUsage,
  AdminAiStatusCount,
  AdminAiTokenTotals,
  AdminAiWorkspaceUsage,
} from '../../ports/admin-ai-reader.port';

export class AdminAiOverviewResponseDto {
  days: number;
  since: Date;
  generations: {
    total: number;
    failed: number;
    processing: number;
    succeeded: number;
    successRate: number | null;
    byStatus: AdminAiStatusCount[];
  };
  tokens: AdminAiTokenTotals;
  cost: {
    tracked: boolean;
    totals: AdminAiCostTotal[];
  };
  byDay: AdminAiDayCount[];
  byCapability: AdminAiCapabilityCount[];
  byModel: AdminAiModelUsage[];
  topWorkspaces: AdminAiWorkspaceUsage[];
  topErrors: AdminAiErrorCount[];
  askEvents: AdminAiStatusCount[];
}
