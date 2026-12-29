import type { AiGenerationStatus } from 'src/modules/ai_assistant/domain/enums/ai-generation-status.enum';

export const ADMIN_AI_PERIOD_DAYS = [7, 30, 90] as const;

export type AdminAiPeriodDays = (typeof ADMIN_AI_PERIOD_DAYS)[number];

export const ADMIN_AI_ERROR_MESSAGE_LENGTH = 200;

export interface AdminAiStatusCount {
  status: string;
  count: number;
}

export interface AdminAiDayCount {
  date: string;
  total: number;
  failed: number;
  promptTokens: number;
  completionTokens: number;
}

export interface AdminAiCapabilityCount {
  capability: string;
  total: number;
  failed: number;
}

export interface AdminAiModelUsage {
  provider: string;
  model: string;
  requests: number;
  totalTokens: number;
}

export interface AdminAiWorkspaceUsage {
  workspaceId: string | null;
  name: string | null;
  generations: number;
  totalTokens: number;
}

export interface AdminAiErrorCount {
  errorCode: string;
  count: number;
}

export interface AdminAiCostTotal {
  currency: string | null;
  amount: number;
}

export interface AdminAiTokenTotals {
  prompt: number;
  completion: number;
  total: number;
}

export interface AdminAiOverviewData {
  generationsByStatus: AdminAiStatusCount[];
  tokens: AdminAiTokenTotals;
  costs: AdminAiCostTotal[];
  byDay: AdminAiDayCount[];
  byCapability: AdminAiCapabilityCount[];
  byModel: AdminAiModelUsage[];
  topWorkspaces: AdminAiWorkspaceUsage[];
  topErrors: AdminAiErrorCount[];
  askEvents: AdminAiStatusCount[];
}

export interface ListAdminAiGenerationsInput {
  since: Date;
  page: number;
  limit: number;
  status?: AiGenerationStatus;
  capability?: string;
  workspaceId?: string;
}

export interface AdminAiGenerationItem {
  id: string;
  capability: string;
  status: string;
  provider: string | null;
  model: string | null;
  workspace: { id: string; name: string | null } | null;
  user: { id: string; username: string | null; email: string | null };
  totalTokens: number;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: Date;
  appliedAt: Date | null;
}

export interface ListAdminAiGenerationsResult {
  items: AdminAiGenerationItem[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminAiReader {
  getOverview(since: Date): Promise<AdminAiOverviewData>;
  listGenerations(
    input: ListAdminAiGenerationsInput,
  ): Promise<ListAdminAiGenerationsResult>;
}
