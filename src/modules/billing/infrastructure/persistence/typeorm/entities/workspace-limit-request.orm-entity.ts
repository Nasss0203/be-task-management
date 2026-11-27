import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from 'src/modules/identity/identity.types';
import { WorkspaceOrmEntity } from 'src/modules/workspace/infrastructure/persistence/typeorm/entities/workspace.orm-entity';
import { BillingPlanOrmEntity } from './billing-plan.orm-entity';

@Entity('workspace_limit_requests')
@Check(
  'CHK_workspace_limit_requests_status',
  `"status" IN ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED')`,
)
@Check(
  'CHK_workspace_limit_requests_requested_amount',
  `"requested_amount" > 0`,
)
@Check(
  'CHK_workspace_limit_requests_approved',
  `"status" <> 'APPROVED' OR ("granted_amount" > 0 AND "plan_id" IS NOT NULL)`,
)
@Check(
  'CHK_workspace_limit_requests_revoked',
  `"status" <> 'REVOKED' OR ("revoked_at" IS NOT NULL AND "revocation_reason" IS NOT NULL)`,
)
@Index('UQ_workspace_limit_requests_pending', ['workspaceId', 'featureCode'], {
  unique: true,
  where: `"status" = 'PENDING'`,
})
@Index('IDX_workspace_limit_requests_workspace_created_at', [
  'workspaceId',
  'createdAt',
])
@Index('IDX_workspace_limit_requests_status_created_at', [
  'status',
  'createdAt',
])
export class WorkspaceLimitRequestOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId: string;

  @ManyToOne(() => WorkspaceOrmEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace: WorkspaceOrmEntity;

  @Column({ name: 'feature_code', type: 'varchar', length: 64 })
  featureCode: string;

  @Column({ name: 'requested_amount', type: 'int' })
  requestedAmount: number;

  @Column({ type: 'varchar', length: 1000 })
  reason: string;

  @Column({ type: 'varchar', length: 16, default: 'PENDING' })
  status: string;

  @Column({ name: 'requested_by', type: 'uuid', nullable: true })
  requestedBy: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'requested_by' })
  requester: User | null;

  @Column({ name: 'granted_amount', type: 'int', nullable: true })
  grantedAmount: number | null;

  @Column({
    name: 'rejection_reason',
    type: 'varchar',
    length: 1000,
    nullable: true,
  })
  rejectionReason: string | null;

  @Column({ name: 'reviewed_by', type: 'uuid', nullable: true })
  reviewedBy: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by' })
  reviewer: User | null;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ name: 'revoked_by', type: 'uuid', nullable: true })
  revokedBy: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'revoked_by' })
  revoker: User | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @Column({
    name: 'revocation_reason',
    type: 'varchar',
    length: 1000,
    nullable: true,
  })
  revocationReason: string | null;

  @Column({ name: 'plan_id', type: 'uuid', nullable: true })
  planId: string | null;

  @ManyToOne(() => BillingPlanOrmEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'plan_id' })
  plan: BillingPlanOrmEntity | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
