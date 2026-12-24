import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';

import { ErrorCode } from 'src/common/constants/error-code.constant';
import type { PersistenceContext } from 'src/shared/infrastructure/persistence/persistence-context';
import { BILLING_TYPES } from '../../billing.types';
import { BillingFeatureCode } from '../../domain/constants/billing-feature-code.constant';
import { SubscriptionStatus } from '../../domain/constants/subscription-status.constant';
import type { BillingPlan } from '../../domain/entities/billing-plan.entity';
import type { WorkspaceSubscription } from '../../domain/entities/workspace-subscription.entity';
import type { BillingFeatureRepository } from '../../domain/repositories/billing-feature.repository';
import type { BillingPlanFeatureRepository } from '../../domain/repositories/billing-plan-feature.repository';
import type { BillingPlanRepository } from '../../domain/repositories/billing-plan.repository';
import {
  isRequestableLimitFeature,
  type WorkspaceLimitRequestRepository,
} from '../../domain/repositories/workspace-limit-request.repository';
import type { WorkspaceSubscriptionRepository } from '../../domain/repositories/workspace-subscription.repository';
import type {
  WorkspaceEntitlementFeatureDto,
  WorkspaceEntitlementsResponseDto,
} from '../dto/response/workspace-entitlements.response.dto';
import type {
  WorkspaceEntitlementPort,
  WorkspacePlan,
} from '../ports/workspace-entitlement.port';
import type {
  UsagePeriod,
  WorkspaceUsage,
  WorkspaceUsageReader,
} from '../ports/workspace-usage-reader.port';

const FREE_PLAN_CODE = 'FREE';
const BYTES_PER_MB = 1024 * 1024;

type PaidPeriod = { start: Date; end: Date };

@Injectable()
export class BillingEntitlementService implements WorkspaceEntitlementPort {
  constructor(
    @Inject(BILLING_TYPES.repositories.WorkspaceSubscriptionRepository)
    private readonly subscriptionRepository: WorkspaceSubscriptionRepository,

    @Inject(BILLING_TYPES.repositories.BillingPlanRepository)
    private readonly planRepository: BillingPlanRepository,

    @Inject(BILLING_TYPES.repositories.BillingFeatureRepository)
    private readonly featureRepository: BillingFeatureRepository,

    @Inject(BILLING_TYPES.repositories.BillingPlanFeatureRepository)
    private readonly planFeatureRepository: BillingPlanFeatureRepository,

    @Inject(BILLING_TYPES.services.WorkspaceUsageReader)
    private readonly usageReader: WorkspaceUsageReader,

    @Inject(BILLING_TYPES.repositories.WorkspaceLimitRequestRepository)
    private readonly limitRequestRepository: WorkspaceLimitRequestRepository,
  ) {}

  async getEntitlements(
    workspaceId: string,
    now = new Date(),
    context?: PersistenceContext,
  ): Promise<WorkspaceEntitlementsResponseDto> {
    const subscription = await this.subscriptionRepository.findByWorkspaceId(
      workspaceId,
      context,
    );
    const paidPeriod = this.resolvePaidPeriod(subscription, now);
    const plan = await this.resolvePlan(subscription, paidPeriod, context);
    const usagePeriod = paidPeriod ?? this.calendarMonth(now);

    const [features, planFeatures, usage, grantedLimits] = await Promise.all([
      this.featureRepository.findAll(context),
      this.planFeatureRepository.findByPlanId(plan.getId(), context),
      this.usageReader.getUsage(workspaceId, usagePeriod, now, context),
      this.limitRequestRepository.findGrantedLimits(
        workspaceId,
        plan.getId(),
        context,
      ),
    ]);
    const valuesByFeatureId = new Map(
      planFeatures.map((planFeature) => [
        planFeature.getFeatureId(),
        planFeature.getValue(),
      ]),
    );

    return {
      workspaceId,
      plan: this.toWorkspacePlan(plan),
      periodStart: paidPeriod?.start ?? null,
      periodEnd: paidPeriod?.end ?? null,
      usagePeriod,
      features: features.flatMap((feature) => {
        const planLimit = valuesByFeatureId.get(feature.getId());

        if (planLimit === undefined) {
          return [];
        }

        const granted = isRequestableLimitFeature(feature.getCode())
          ? grantedLimits.get(feature.getCode())
          : undefined;
        const limit =
          typeof planLimit === 'number' && granted !== undefined
            ? Math.max(planLimit, granted)
            : planLimit;

        return [
          {
            code: feature.getCode(),
            name: feature.getName(),
            valueType: feature.getValueType(),
            limit,
            usage: this.usageFor(feature.getCode(), usage),
          },
        ];
      }),
    };
  }

  async getPlans(
    workspaceIds: string[],
    now = new Date(),
  ): Promise<Map<string, WorkspacePlan>> {
    if (workspaceIds.length === 0) return new Map();

    const [subscriptions, freePlan] = await Promise.all([
      this.subscriptionRepository.findByWorkspaceIds(workspaceIds),
      this.planRepository.findByCode(FREE_PLAN_CODE),
    ]);
    const activePlanIds = new Map(
      subscriptions
        .filter((subscription) =>
          this.hasUnexpiredPlan(
            subscription,
            this.resolvePaidPeriod(subscription, now),
          ),
        )
        .map((subscription) => [
          subscription.getWorkspaceId(),
          subscription.getPlanId(),
        ]),
    );
    const activePlans =
      activePlanIds.size > 0
        ? await this.planRepository.findByIds([
            ...new Set(activePlanIds.values()),
          ])
        : [];
    const plansById = new Map(activePlans.map((plan) => [plan.getId(), plan]));

    return new Map(
      workspaceIds.flatMap((workspaceId): [string, WorkspacePlan][] => {
        const activePlanId = activePlanIds.get(workspaceId);
        const plan =
          activePlanId === undefined ? freePlan : plansById.get(activePlanId);

        return plan ? [[workspaceId, this.toWorkspacePlan(plan)]] : [];
      }),
    );
  }

  async assertWithinLimit(
    workspaceId: string,
    feature: BillingFeatureCode,
    increment = 1,
    context?: PersistenceContext,
  ): Promise<void> {
    if (context && feature !== BillingFeatureCode.PUBLIC_PAGE) {
      await this.usageReader.lockWorkspace(workspaceId, context);
    }

    const entitlements = await this.getEntitlements(
      workspaceId,
      new Date(),
      context,
    );
    const entitlement = entitlements.features.find(
      (item) => item.code === String(feature),
    );

    if (!entitlement || this.isWithinLimit(entitlement, increment)) {
      return;
    }

    throw new HttpException(
      {
        code: ErrorCode.WORKSPACE_LIMIT_EXCEEDED,
        message: `Workspace plan limit reached: ${feature}`,
        details: {
          feature,
          limit: entitlement.limit,
          usage: entitlement.usage,
        },
      },
      HttpStatus.FORBIDDEN,
    );
  }

  private isWithinLimit(
    entitlement: WorkspaceEntitlementFeatureDto,
    increment: number,
  ): boolean {
    if (typeof entitlement.limit === 'boolean') {
      return entitlement.limit;
    }

    if (typeof entitlement.limit !== 'number') {
      return true;
    }

    return (entitlement.usage ?? 0) + increment <= entitlement.limit;
  }

  private resolvePaidPeriod(
    subscription: WorkspaceSubscription | null,
    now: Date,
  ): PaidPeriod | null {
    const start = subscription?.getCurrentPeriodStart();
    const end = subscription?.getCurrentPeriodEnd();

    if (!subscription || !start || !end || !subscription.hasPaidAccessAt(now)) {
      return null;
    }

    return { start, end };
  }

  private hasUnexpiredPlan(
    subscription: WorkspaceSubscription | null,
    paidPeriod: PaidPeriod | null,
  ): boolean {
    return (
      paidPeriod !== null ||
      (subscription?.getStatus() === SubscriptionStatus.ACTIVE &&
        subscription.getCurrentPeriodEnd() === null &&
        subscription.getCurrentPeriodStart() === null)
    );
  }

  private toWorkspacePlan(plan: BillingPlan): WorkspacePlan {
    return { id: plan.getId(), code: plan.getCode(), name: plan.getName() };
  }

  private async resolvePlan(
    subscription: WorkspaceSubscription | null,
    paidPeriod: PaidPeriod | null,
    context?: PersistenceContext,
  ): Promise<BillingPlan> {
    const isUnexpiredPlan = this.hasUnexpiredPlan(subscription, paidPeriod);

    const plan =
      isUnexpiredPlan && subscription
        ? await this.planRepository.findById(subscription.getPlanId(), context)
        : await this.planRepository.findByCode(FREE_PLAN_CODE, context);

    if (!plan) {
      throw new InternalServerErrorException(
        isUnexpiredPlan
          ? 'Workspace subscription billing plan is not configured'
          : 'FREE billing plan is not configured',
      );
    }

    return plan;
  }

  private calendarMonth(now: Date): UsagePeriod {
    return {
      start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
      end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
    };
  }

  private usageFor(code: string, usage: WorkspaceUsage): number | null {
    const usageByCode: Record<string, number> = {
      [BillingFeatureCode.MAX_MEMBERS]: usage.members,
      [BillingFeatureCode.MAX_TEAMSPACES]: usage.teamspaces,
      [BillingFeatureCode.MAX_STORAGE_MB]: usage.storageBytes / BYTES_PER_MB,
      [BillingFeatureCode.AI_REQUESTS_MONTHLY]: usage.aiRequests,
    };

    return usageByCode[code] ?? null;
  }
}
