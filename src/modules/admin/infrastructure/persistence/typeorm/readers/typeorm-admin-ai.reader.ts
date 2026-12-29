import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  ADMIN_AI_ERROR_MESSAGE_LENGTH,
  type AdminAiCapabilityCount,
  type AdminAiCostTotal,
  type AdminAiDayCount,
  type AdminAiErrorCount,
  type AdminAiGenerationItem,
  type AdminAiModelUsage,
  type AdminAiOverviewData,
  type AdminAiReader,
  type AdminAiStatusCount,
  type AdminAiTokenTotals,
  type AdminAiWorkspaceUsage,
  type ListAdminAiGenerationsInput,
  type ListAdminAiGenerationsResult,
} from '../../../../application/ports/admin-ai-reader.port';

type Numeric = number | string;

interface GenerationRawRow {
  id: string;
  capability: string;
  status: string;
  provider: string | null;
  model: string | null;
  workspaceId: string | null;
  workspaceName: string | null;
  userId: string;
  username: string | null;
  email: string | null;
  totalTokens: Numeric;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: Date | string;
  appliedAt: Date | string | null;
}

const TOP_LIMIT = 5;

const GENERATIONS_FROM = `
  FROM ai_generations generation
  LEFT JOIN workspaces generation_workspace
    ON generation_workspace.id = generation.workspace_id
  LEFT JOIN users generation_user ON generation_user.id = generation.user_id
  WHERE generation.created_at >= $1
    AND ($2::text IS NULL OR generation.status::text = $2)
    AND ($3::text IS NULL OR generation.capability = $3)
    AND ($4::uuid IS NULL OR generation.workspace_id = $4)
`;

const toNumber = (value: Numeric | null | undefined): number =>
  value === null || value === undefined ? 0 : Number(value);

const toDate = (value: Date | string): Date =>
  value instanceof Date ? value : new Date(value);

@Injectable()
export class TypeOrmAdminAiReader implements AdminAiReader {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(since: Date): Promise<AdminAiOverviewData> {
    return {
      generationsByStatus: await this.countGenerationsByStatus(since),
      tokens: await this.sumTokens(since),
      costs: await this.sumCosts(since),
      byDay: await this.countByDay(since),
      byCapability: await this.countByCapability(since),
      byModel: await this.sumByModel(since),
      topWorkspaces: await this.topWorkspaces(since),
      topErrors: await this.topErrors(since),
      askEvents: await this.countAskEvents(since),
    };
  }

  async listGenerations(
    input: ListAdminAiGenerationsInput,
  ): Promise<ListAdminAiGenerationsResult> {
    const filters = [
      input.since,
      input.status ?? null,
      input.capability ?? null,
      input.workspaceId ?? null,
    ];

    const [rows, totals] = await Promise.all([
      this.dataSource.query<GenerationRawRow[]>(
        `
          SELECT
            generation.id,
            generation.capability,
            generation.status::text AS status,
            generation.provider,
            generation.model,
            generation.workspace_id AS "workspaceId",
            generation_workspace.name AS "workspaceName",
            generation.user_id AS "userId",
            generation_user.username,
            generation_user.email,
            (
              SELECT COALESCE(SUM(usage.total_tokens), 0)
              FROM ai_usage usage
              WHERE usage.generation_id = generation.id
            ) AS "totalTokens",
            generation.error_code AS "errorCode",
            left(generation.error_message, ${ADMIN_AI_ERROR_MESSAGE_LENGTH}) AS "errorMessage",
            generation.created_at AS "createdAt",
            generation.applied_at AS "appliedAt"
          ${GENERATIONS_FROM}
          ORDER BY generation.created_at DESC, generation.id DESC
          LIMIT $5 OFFSET $6
        `,
        [...filters, input.limit, (input.page - 1) * input.limit],
      ),
      this.dataSource.query<Array<{ total: Numeric }>>(
        `SELECT COUNT(*)::int AS total ${GENERATIONS_FROM}`,
        filters,
      ),
    ]);

    return {
      items: rows.map(
        (row): AdminAiGenerationItem => ({
          id: row.id,
          capability: row.capability,
          status: row.status,
          provider: row.provider,
          model: row.model,
          workspace: row.workspaceId
            ? { id: row.workspaceId, name: row.workspaceName }
            : null,
          user: { id: row.userId, username: row.username, email: row.email },
          totalTokens: toNumber(row.totalTokens),
          errorCode: row.errorCode,
          errorMessage: row.errorMessage,
          createdAt: toDate(row.createdAt),
          appliedAt: row.appliedAt ? toDate(row.appliedAt) : null,
        }),
      ),
      total: toNumber(totals[0]?.total),
      page: input.page,
      limit: input.limit,
    };
  }

  private async countGenerationsByStatus(
    since: Date,
  ): Promise<AdminAiStatusCount[]> {
    const rows = await this.dataSource.query<
      Array<{ status: string; count: Numeric }>
    >(
      `
        SELECT status::text AS status, COUNT(*)::int AS count
        FROM ai_generations
        WHERE created_at >= $1
        GROUP BY status
        ORDER BY count DESC, status
      `,
      [since],
    );

    return rows.map((row) => ({
      status: row.status,
      count: toNumber(row.count),
    }));
  }

  private async sumTokens(since: Date): Promise<AdminAiTokenTotals> {
    const rows = await this.dataSource.query<
      Array<{ prompt: Numeric; completion: Numeric; total: Numeric }>
    >(
      `
        SELECT
          COALESCE(SUM(prompt_tokens), 0)::bigint AS prompt,
          COALESCE(SUM(completion_tokens), 0)::bigint AS completion,
          COALESCE(SUM(total_tokens), 0)::bigint AS total
        FROM ai_usage
        WHERE created_at >= $1
      `,
      [since],
    );

    return {
      prompt: toNumber(rows[0]?.prompt),
      completion: toNumber(rows[0]?.completion),
      total: toNumber(rows[0]?.total),
    };
  }

  private async sumCosts(since: Date): Promise<AdminAiCostTotal[]> {
    const rows = await this.dataSource.query<
      Array<{ currency: string | null; amount: Numeric }>
    >(
      `
        SELECT currency, SUM(estimated_cost) AS amount
        FROM ai_usage
        WHERE created_at >= $1 AND estimated_cost IS NOT NULL
        GROUP BY currency
        ORDER BY currency NULLS LAST
      `,
      [since],
    );

    return rows.map((row) => ({
      currency: row.currency,
      amount: toNumber(row.amount),
    }));
  }

  private async countByDay(since: Date): Promise<AdminAiDayCount[]> {
    const rows = await this.dataSource.query<
      Array<{
        date: string;
        total: Numeric;
        failed: Numeric;
        promptTokens: Numeric;
        completionTokens: Numeric;
      }>
    >(
      `
        SELECT
          to_char(day, 'YYYY-MM-DD') AS date,
          COUNT(generation.id)::int AS total,
          COUNT(generation.id) FILTER (
            WHERE generation.status::text = 'FAILED'
          )::int AS failed,
          COALESCE(tokens.prompt, 0)::bigint AS "promptTokens",
          COALESCE(tokens.completion, 0)::bigint AS "completionTokens"
        FROM generate_series(
          date_trunc('day', $1::timestamptz AT TIME ZONE 'UTC'),
          date_trunc('day', now() AT TIME ZONE 'UTC'),
          interval '1 day'
        ) AS day
        LEFT JOIN ai_generations generation
          ON generation.created_at >= (day AT TIME ZONE 'UTC')
          AND generation.created_at < ((day + interval '1 day') AT TIME ZONE 'UTC')
        LEFT JOIN LATERAL (
          SELECT
            SUM(usage.prompt_tokens) AS prompt,
            SUM(usage.completion_tokens) AS completion
          FROM ai_usage usage
          WHERE usage.created_at >= (day AT TIME ZONE 'UTC')
            AND usage.created_at < ((day + interval '1 day') AT TIME ZONE 'UTC')
        ) tokens ON true
        GROUP BY day, tokens.prompt, tokens.completion
        ORDER BY day
      `,
      [since],
    );

    return rows.map((row) => ({
      date: row.date,
      total: toNumber(row.total),
      failed: toNumber(row.failed),
      promptTokens: toNumber(row.promptTokens),
      completionTokens: toNumber(row.completionTokens),
    }));
  }

  private async countByCapability(
    since: Date,
  ): Promise<AdminAiCapabilityCount[]> {
    const rows = await this.dataSource.query<
      Array<{ capability: string; total: Numeric; failed: Numeric }>
    >(
      `
        SELECT
          capability,
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status::text = 'FAILED')::int AS failed
        FROM ai_generations
        WHERE created_at >= $1
        GROUP BY capability
        ORDER BY total DESC, capability
      `,
      [since],
    );

    return rows.map((row) => ({
      capability: row.capability,
      total: toNumber(row.total),
      failed: toNumber(row.failed),
    }));
  }

  private async sumByModel(since: Date): Promise<AdminAiModelUsage[]> {
    const rows = await this.dataSource.query<
      Array<{
        provider: string;
        model: string;
        requests: Numeric;
        totalTokens: Numeric;
      }>
    >(
      `
        SELECT
          provider,
          model,
          COUNT(*)::int AS requests,
          COALESCE(SUM(total_tokens), 0)::bigint AS "totalTokens"
        FROM ai_usage
        WHERE created_at >= $1
        GROUP BY provider, model
        ORDER BY requests DESC, provider, model
      `,
      [since],
    );

    return rows.map((row) => ({
      provider: row.provider,
      model: row.model,
      requests: toNumber(row.requests),
      totalTokens: toNumber(row.totalTokens),
    }));
  }

  private async topWorkspaces(since: Date): Promise<AdminAiWorkspaceUsage[]> {
    const rows = await this.dataSource.query<
      Array<{
        workspaceId: string | null;
        name: string | null;
        generations: Numeric;
        totalTokens: Numeric;
      }>
    >(
      `
        WITH generation_counts AS (
          SELECT workspace_id, COUNT(*)::int AS generations
          FROM ai_generations
          WHERE created_at >= $1
          GROUP BY workspace_id
        ),
        token_sums AS (
          SELECT workspace_id, SUM(total_tokens)::bigint AS total_tokens
          FROM ai_usage
          WHERE created_at >= $1
          GROUP BY workspace_id
        )
        SELECT
          generation_counts.workspace_id AS "workspaceId",
          usage_workspace.name,
          generation_counts.generations,
          COALESCE(token_sums.total_tokens, 0) AS "totalTokens"
        FROM generation_counts
        LEFT JOIN token_sums
          ON token_sums.workspace_id IS NOT DISTINCT FROM generation_counts.workspace_id
        LEFT JOIN workspaces usage_workspace
          ON usage_workspace.id = generation_counts.workspace_id
        ORDER BY generation_counts.generations DESC, "totalTokens" DESC
        LIMIT ${TOP_LIMIT}
      `,
      [since],
    );

    return rows.map((row) => ({
      workspaceId: row.workspaceId,
      name: row.name,
      generations: toNumber(row.generations),
      totalTokens: toNumber(row.totalTokens),
    }));
  }

  private async topErrors(since: Date): Promise<AdminAiErrorCount[]> {
    const rows = await this.dataSource.query<
      Array<{ errorCode: string; count: Numeric }>
    >(
      `
        SELECT error_code AS "errorCode", COUNT(*)::int AS count
        FROM ai_generations
        WHERE created_at >= $1 AND error_code IS NOT NULL
        GROUP BY error_code
        ORDER BY count DESC, error_code
        LIMIT ${TOP_LIMIT}
      `,
      [since],
    );

    return rows.map((row) => ({
      errorCode: row.errorCode,
      count: toNumber(row.count),
    }));
  }

  private async countAskEvents(since: Date): Promise<AdminAiStatusCount[]> {
    const rows = await this.dataSource.query<
      Array<{ status: string; count: Numeric }>
    >(
      `
        SELECT status, COUNT(*)::int AS count
        FROM ai_ask_events
        WHERE created_at >= $1
        GROUP BY status
        ORDER BY count DESC, status
      `,
      [since],
    );

    return rows.map((row) => ({
      status: row.status,
      count: toNumber(row.count),
    }));
  }
}
