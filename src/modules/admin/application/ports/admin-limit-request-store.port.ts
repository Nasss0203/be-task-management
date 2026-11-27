import type { AdminActionActor } from '../../domain/audit/admin-action';

export const ADMIN_LIMIT_REQUEST_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'REVOKED',
] as const;

export type AdminLimitRequestStatus =
  (typeof ADMIN_LIMIT_REQUEST_STATUSES)[number];

export interface AdminLimitRequestItem {
  id: string;
  workspace: { id: string; name: string | null };
  featureCode: string;
  requestedAmount: number;
  reason: string;
  status: AdminLimitRequestStatus;
  requester: { id: string; email: string | null } | null;
  grantedAmount: number | null;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  revokedBy: string | null;
  revokedAt: Date | null;
  revocationReason: string | null;
  createdAt: Date;
}

export interface ApproveAdminLimitRequestInput {
  requestId: string;
  grantedAmount: number;
  planId: string;
  actor: AdminActionActor;
}

export interface RejectAdminLimitRequestInput {
  requestId: string;
  reason: string;
  actor: AdminActionActor;
}

export interface RevokeAdminLimitRequestInput {
  requestId: string;
  reason: string;
  actor: AdminActionActor;
}

export interface AdminLimitRequestStore {
  list(status?: AdminLimitRequestStatus): Promise<AdminLimitRequestItem[]>;

  findById(requestId: string): Promise<AdminLimitRequestItem | null>;

  approve(
    input: ApproveAdminLimitRequestInput,
  ): Promise<AdminLimitRequestItem | null>;

  reject(
    input: RejectAdminLimitRequestInput,
  ): Promise<AdminLimitRequestItem | null>;

  revoke(
    input: RevokeAdminLimitRequestInput,
  ): Promise<AdminLimitRequestItem | null>;
}
