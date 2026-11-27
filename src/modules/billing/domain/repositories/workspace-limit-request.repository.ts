import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import { BillingFeatureCode } from '../constants/billing-feature-code.constant';

export const REQUESTABLE_LIMIT_FEATURES = [
  BillingFeatureCode.MAX_MEMBERS,
  BillingFeatureCode.MAX_TEAMSPACES,
  BillingFeatureCode.MAX_STORAGE_MB,
] as const;

export type RequestableLimitFeature =
  (typeof REQUESTABLE_LIMIT_FEATURES)[number];

export function isRequestableLimitFeature(
  code: string,
): code is RequestableLimitFeature {
  return (REQUESTABLE_LIMIT_FEATURES as readonly string[]).includes(code);
}

export const WORKSPACE_LIMIT_REQUEST_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'REVOKED',
] as const;

export type WorkspaceLimitRequestStatus =
  (typeof WORKSPACE_LIMIT_REQUEST_STATUSES)[number];

export interface WorkspaceLimitRequest {
  id: string;
  workspaceId: string;
  featureCode: string;
  requestedAmount: number;
  reason: string;
  status: WorkspaceLimitRequestStatus;
  requestedBy: string | null;
  grantedAmount: number | null;
  rejectionReason: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

export interface NewWorkspaceLimitRequest {
  workspaceId: string;
  featureCode: RequestableLimitFeature;
  requestedAmount: number;
  reason: string;
  requestedBy: string;
}

export interface WorkspaceLimitRequestRepository {
  createPending(
    input: NewWorkspaceLimitRequest,
    context?: PersistenceContext,
  ): Promise<WorkspaceLimitRequest | null>;

  listByWorkspace(workspaceId: string): Promise<WorkspaceLimitRequest[]>;

  findGrantedLimits(
    workspaceId: string,
    planId: string,
    context?: PersistenceContext,
  ): Promise<Map<string, number>>;
}
