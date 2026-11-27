import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type {
  AdminLimitRequestItem,
  AdminLimitRequestStatus,
  AdminLimitRequestStore,
  ApproveAdminLimitRequestInput,
  RejectAdminLimitRequestInput,
  RevokeAdminLimitRequestInput,
} from '../../../../application/ports/admin-limit-request-store.port';
import { insertAdminAction } from './typeorm-admin-action.recorder';

const LIST_LIMIT = 200;

interface QueryRunnerLike {
  query(sql: string, parameters?: unknown[]): Promise<unknown>;
}

interface LimitRequestRow {
  id: string;
  workspaceId: string;
  workspaceName: string | null;
  featureCode: string;
  requestedAmount: number;
  reason: string;
  status: AdminLimitRequestStatus;
  requestedBy: string | null;
  requesterEmail: string | null;
  grantedAmount: number | null;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | string | null;
  revokedBy: string | null;
  revokedAt: Date | string | null;
  revocationReason: string | null;
  createdAt: Date | string;
}

const SELECT_REQUESTS = `
  SELECT
    r.id,
    r.workspace_id AS "workspaceId",
    w.name AS "workspaceName",
    r.feature_code AS "featureCode",
    r.requested_amount AS "requestedAmount",
    r.reason,
    r.status,
    r.requested_by AS "requestedBy",
    u.email AS "requesterEmail",
    r.granted_amount AS "grantedAmount",
    r.rejection_reason AS "rejectionReason",
    r.reviewed_by AS "reviewedBy",
    r.reviewed_at AS "reviewedAt",
    r.revoked_by AS "revokedBy",
    r.revoked_at AS "revokedAt",
    r.revocation_reason AS "revocationReason",
    r.created_at AS "createdAt"
  FROM workspace_limit_requests r
  LEFT JOIN workspaces w ON w.id = r.workspace_id
  LEFT JOIN users u ON u.id = r.requested_by
`;

function toItem(row: LimitRequestRow): AdminLimitRequestItem {
  return {
    id: row.id,
    workspace: { id: row.workspaceId, name: row.workspaceName },
    featureCode: row.featureCode,
    requestedAmount: row.requestedAmount,
    reason: row.reason,
    status: row.status,
    requester: row.requestedBy
      ? { id: row.requestedBy, email: row.requesterEmail }
      : null,
    grantedAmount: row.grantedAmount,
    rejectionReason: row.rejectionReason,
    reviewedBy: row.reviewedBy,
    reviewedAt: row.reviewedAt === null ? null : new Date(row.reviewedAt),
    revokedBy: row.revokedBy,
    revokedAt: row.revokedAt === null ? null : new Date(row.revokedAt),
    revocationReason: row.revocationReason,
    createdAt: new Date(row.createdAt),
  };
}

async function selectById(
  runner: QueryRunnerLike,
  requestId: string,
): Promise<AdminLimitRequestItem | null> {
  const rows = (await runner.query(`${SELECT_REQUESTS} WHERE r.id = $1`, [
    requestId,
  ])) as LimitRequestRow[];

  return rows[0] ? toItem(rows[0]) : null;
}

@Injectable()
export class TypeOrmAdminLimitRequestStore implements AdminLimitRequestStore {
  constructor(private readonly dataSource: DataSource) {}

  async list(
    status?: AdminLimitRequestStatus,
  ): Promise<AdminLimitRequestItem[]> {
    const rows = await this.dataSource.query<LimitRequestRow[]>(
      `${SELECT_REQUESTS}
       WHERE ($1::varchar IS NULL OR r.status = $1)
       ORDER BY r.created_at DESC
       LIMIT ${LIST_LIMIT}`,
      [status ?? null],
    );

    return rows.map(toItem);
  }

  findById(requestId: string): Promise<AdminLimitRequestItem | null> {
    return selectById(this.dataSource, requestId);
  }

  approve(
    input: ApproveAdminLimitRequestInput,
  ): Promise<AdminLimitRequestItem | null> {
    return this.dataSource.transaction(async (manager) => {
      const [, affected] = await manager.query<[unknown[], number]>(
        `
          UPDATE workspace_limit_requests
          SET
            status = 'APPROVED',
            granted_amount = $2,
            plan_id = $3,
            reviewed_by = $4,
            reviewed_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $1 AND status = 'PENDING'
          RETURNING id
        `,
        [
          input.requestId,
          input.grantedAmount,
          input.planId,
          input.actor.userId,
        ],
      );

      if (affected === 0) {
        return null;
      }

      const request = await selectById(manager, input.requestId);

      await insertAdminAction(manager, {
        actor: input.actor,
        action: 'LIMIT_REQUEST_APPROVED',
        targetType: 'LIMIT_REQUEST',
        targetId: input.requestId,
        changes: {
          status: { from: 'PENDING', to: 'APPROVED' },
          workspaceId: { to: request?.workspace.id },
          featureCode: { to: request?.featureCode },
          grantedAmount: { to: input.grantedAmount },
          planId: { to: input.planId },
        },
      });

      return request;
    });
  }

  reject(
    input: RejectAdminLimitRequestInput,
  ): Promise<AdminLimitRequestItem | null> {
    return this.dataSource.transaction(async (manager) => {
      const [, affected] = await manager.query<[unknown[], number]>(
        `
          UPDATE workspace_limit_requests
          SET
            status = 'REJECTED',
            rejection_reason = $2,
            reviewed_by = $3,
            reviewed_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $1 AND status = 'PENDING'
          RETURNING id
        `,
        [input.requestId, input.reason, input.actor.userId],
      );

      if (affected === 0) {
        return null;
      }

      const request = await selectById(manager, input.requestId);

      await insertAdminAction(manager, {
        actor: input.actor,
        action: 'LIMIT_REQUEST_REJECTED',
        targetType: 'LIMIT_REQUEST',
        targetId: input.requestId,
        changes: {
          status: { from: 'PENDING', to: 'REJECTED' },
          workspaceId: { to: request?.workspace.id },
          featureCode: { to: request?.featureCode },
          reason: { to: input.reason },
        },
      });

      return request;
    });
  }

  revoke(
    input: RevokeAdminLimitRequestInput,
  ): Promise<AdminLimitRequestItem | null> {
    return this.dataSource.transaction(async (manager) => {
      const [revokedRows] = await manager.query<
        [{ id: string; grantedAmount: number | null }[], number]
      >(
        `
          UPDATE workspace_limit_requests grant_row
          SET
            status = 'REVOKED',
            revocation_reason = $2,
            revoked_by = $3,
            revoked_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
          FROM workspace_limit_requests target
          WHERE target.id = $1
            AND target.status = 'APPROVED'
            AND grant_row.workspace_id = target.workspace_id
            AND grant_row.feature_code = target.feature_code
            AND grant_row.status = 'APPROVED'
          RETURNING grant_row.id, grant_row.granted_amount AS "grantedAmount"
        `,
        [input.requestId, input.reason, input.actor.userId],
      );

      if (!revokedRows.some((row) => row.id === input.requestId)) {
        return null;
      }

      const request = await selectById(manager, input.requestId);

      await insertAdminAction(manager, {
        actor: input.actor,
        action: 'LIMIT_REQUEST_REVOKED',
        targetType: 'LIMIT_REQUEST',
        targetId: input.requestId,
        changes: {
          status: { from: 'APPROVED', to: 'REVOKED' },
          workspaceId: { to: request?.workspace.id },
          featureCode: { to: request?.featureCode },
          revokedRequests: { from: revokedRows },
          reason: { to: input.reason },
        },
      });

      return request;
    });
  }
}
