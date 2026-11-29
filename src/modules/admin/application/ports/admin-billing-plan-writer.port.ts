import type {
  AdminActionActor,
  AdminActionChanges,
} from '../../domain/audit/admin-action';

export type AdminBillingPlanFeatureValue = boolean | number | string;

export interface UpdateAdminBillingPlanFeatureInput {
  featureId: string;
  value: AdminBillingPlanFeatureValue;
}

export interface UpdateAdminBillingPlanInput {
  planId: string;
  name: string;
  description: string | null;
  isActive: boolean;
  isPublic: boolean;
  features: readonly UpdateAdminBillingPlanFeatureInput[];
  actor: AdminActionActor;
  changes: AdminActionChanges;
}

export interface UpdateAdminBillingPlanPricingInput {
  planId: string;
  monthlyPriceId: string;
  yearlyPriceId: string;
  monthlyAmount: number;
  yearlyDiscountBps: number;
  actor: AdminActionActor;
}

export type UpdateAdminBillingPlanPricingResult =
  | 'UPDATED'
  | 'PLAN_NOT_FOUND'
  | 'CONFLICT'
  | 'UNCHANGED';

export interface AdminBillingPlanWriter {
  updatePlan(input: UpdateAdminBillingPlanInput): Promise<boolean>;

  updatePricing(
    input: UpdateAdminBillingPlanPricingInput,
  ): Promise<UpdateAdminBillingPlanPricingResult>;
}
