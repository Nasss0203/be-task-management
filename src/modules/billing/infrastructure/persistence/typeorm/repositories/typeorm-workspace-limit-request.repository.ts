import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import { EntityManager, Repository } from 'typeorm';

import type {
  NewWorkspaceLimitRequest,
  WorkspaceLimitRequest,
  WorkspaceLimitRequestRepository,
  WorkspaceLimitRequestStatus,
} from '../../../../domain/repositories/workspace-limit-request.repository';
import { WorkspaceLimitRequestOrmEntity } from '../entities/workspace-limit-request.orm-entity';

type WorkspaceLimitRequestRow = {
  id: string;
  workspace_id: string;
  feature_code: string;
  requested_amount: number;
  reason: string;
  status: string;
  requested_by: string | null;
  granted_amount: number | null;
  rejection_reason: string | null;
  reviewed_at: Date | null;
  created_at: Date;
};

const COLUMNS = `id, workspace_id, feature_code, requested_amount, reason, status,
  requested_by, granted_amount, rejection_reason, reviewed_at, created_at`;

const toRequest = (row: WorkspaceLimitRequestRow): WorkspaceLimitRequest => ({
  id: row.id,
  workspaceId: row.workspace_id,
  featureCode: row.feature_code,
  requestedAmount: row.requested_amount,
  reason: row.reason,
  status: row.status as WorkspaceLimitRequestStatus,
  requestedBy: row.requested_by,
  grantedAmount: row.granted_amount,
  rejectionReason: row.rejection_reason,
  reviewedAt: row.reviewed_at,
  createdAt: row.created_at,
});

@Injectable()
export class TypeOrmWorkspaceLimitRequestRepository implements WorkspaceLimitRequestRepository {
  constructor(
    @InjectRepository(WorkspaceLimitRequestOrmEntity)
    private readonly repository: Repository<WorkspaceLimitRequestOrmEntity>,
  ) {}

  private runner(context?: PersistenceContext) {
    return context ? (context as EntityManager) : this.repository;
  }

  async createPending(
    input: NewWorkspaceLimitRequest,
    context?: PersistenceContext,
  ): Promise<WorkspaceLimitRequest | null> {
    const rows = await this.runner(context).query<WorkspaceLimitRequestRow[]>(
      `INSERT INTO workspace_limit_requests
         (workspace_id, feature_code, requested_amount, reason, requested_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (workspace_id, feature_code) WHERE status = 'PENDING' DO NOTHING
       RETURNING ${COLUMNS}`,
      [
        input.workspaceId,
        input.featureCode,
        input.requestedAmount,
        input.reason,
        input.requestedBy,
      ],
    );

    return rows[0] ? toRequest(rows[0]) : null;
  }

  async listByWorkspace(workspaceId: string): Promise<WorkspaceLimitRequest[]> {
    const rows = await this.repository.query<WorkspaceLimitRequestRow[]>(
      `SELECT ${COLUMNS}
       FROM workspace_limit_requests
       WHERE workspace_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [workspaceId],
    );

    return rows.map(toRequest);
  }

  async findGrantedLimits(
    workspaceId: string,
    planId: string,
    context?: PersistenceContext,
  ): Promise<Map<string, number>> {
    const rows = await this.runner(context).query<
      { feature_code: string; granted_amount: number }[]
    >(
      `SELECT feature_code, MAX(granted_amount)::int AS granted_amount
       FROM workspace_limit_requests
       WHERE workspace_id = $1 AND plan_id = $2 AND status = 'APPROVED'
       GROUP BY feature_code`,
      [workspaceId, planId],
    );

    return new Map(rows.map((row) => [row.feature_code, row.granted_amount]));
  }
}
