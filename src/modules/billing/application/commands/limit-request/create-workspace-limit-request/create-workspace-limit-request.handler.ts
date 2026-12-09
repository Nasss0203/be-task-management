import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  ADMIN_ROOM,
  ADMIN_CHANGED,
  REALTIME_PUBLISHER,
  type RealtimePublisher,
} from 'src/shared/application/ports/realtime-publisher.port';

import { BILLING_TYPES } from '../../../../billing.types';
import type { BillingFeatureRepository } from '../../../../domain/repositories/billing-feature.repository';
import type { BillingPlanFeatureRepository } from '../../../../domain/repositories/billing-plan-feature.repository';
import type { BillingPlanRepository } from '../../../../domain/repositories/billing-plan.repository';
import type {
  WorkspaceLimitRequest,
  WorkspaceLimitRequestRepository,
} from '../../../../domain/repositories/workspace-limit-request.repository';
import { BillingEntitlementService } from '../../../services/billing-entitlement.service';
import { CreateWorkspaceLimitRequestCommand } from './create-workspace-limit-request.command';

@Injectable()
export class CreateWorkspaceLimitRequestHandler {
  constructor(
    @Inject(BILLING_TYPES.services.BillingEntitlementService)
    private readonly entitlementService: BillingEntitlementService,

    @Inject(BILLING_TYPES.repositories.BillingPlanRepository)
    private readonly planRepository: BillingPlanRepository,

    @Inject(BILLING_TYPES.repositories.BillingFeatureRepository)
    private readonly featureRepository: BillingFeatureRepository,

    @Inject(BILLING_TYPES.repositories.BillingPlanFeatureRepository)
    private readonly planFeatureRepository: BillingPlanFeatureRepository,

    @Inject(BILLING_TYPES.repositories.WorkspaceLimitRequestRepository)
    private readonly limitRequestRepository: WorkspaceLimitRequestRepository,
    @Inject(REALTIME_PUBLISHER)
    private readonly realtime: RealtimePublisher,
  ) {}

  async execute(
    command: CreateWorkspaceLimitRequestCommand,
  ): Promise<WorkspaceLimitRequest> {
    const entitlements = await this.entitlementService.getEntitlements(
      command.workspaceId,
    );
    const currentLimit = entitlements.features.find(
      (feature) => feature.code === String(command.featureCode),
    )?.limit;

    if (typeof currentLimit !== 'number') {
      throw new BadRequestException(
        'This limit cannot be raised for the workspace plan',
      );
    }

    if (command.requestedAmount <= currentLimit) {
      throw new BadRequestException(
        'Requested amount must be greater than the current limit',
      );
    }

    if (await this.hasHigherPlan(command.featureCode, currentLimit)) {
      throw new BadRequestException(
        'A higher plan includes more of this limit. Upgrade the plan instead',
      );
    }

    const request = await this.limitRequestRepository.createPending({
      workspaceId: command.workspaceId,
      featureCode: command.featureCode,
      requestedAmount: command.requestedAmount,
      reason: command.reason,
      requestedBy: command.requestedBy,
    });

    if (!request) {
      throw new ConflictException(
        'A request for this limit is already pending review',
      );
    }

    this.realtime.publish(ADMIN_ROOM, {
      type: ADMIN_CHANGED,
      payload: { kind: 'limit-requests' },
    });

    return request;
  }

  private async hasHigherPlan(
    featureCode: string,
    currentLimit: number,
  ): Promise<boolean> {
    const [plans, features] = await Promise.all([
      this.planRepository.findActivePublic(),
      this.featureRepository.findAll(),
    ]);
    const featureId = features
      .find((feature) => feature.getCode() === featureCode)
      ?.getId();

    if (!featureId || plans.length === 0) {
      return false;
    }

    const planFeatures = await this.planFeatureRepository.findByPlanIds(
      plans.map((plan) => plan.getId()),
    );

    return planFeatures.some((planFeature) => {
      const value = planFeature.getValue();
      return (
        planFeature.getFeatureId() === featureId &&
        typeof value === 'number' &&
        value > currentLimit
      );
    });
  }
}
