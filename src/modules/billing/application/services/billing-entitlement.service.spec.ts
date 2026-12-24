import { HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ErrorCode } from 'src/common/constants/error-code.constant';
import { BILLING_TYPES } from '../../billing.types';
import { BillingFeatureCode } from '../../domain/constants/billing-feature-code.constant';
import { BillingFeatureValueType } from '../../domain/constants/billing-feature-value-type.constant';
import { BillingProvider } from '../../domain/constants/billing-provider.constant';
import { SubscriptionStatus } from '../../domain/constants/subscription-status.constant';
import { BillingFeature } from '../../domain/entities/billing-feature.entity';
import { BillingPlanFeature } from '../../domain/entities/billing-plan-feature.entity';
import { BillingPlan } from '../../domain/entities/billing-plan.entity';
import { WorkspaceSubscription } from '../../domain/entities/workspace-subscription.entity';
import type { WorkspaceUsage } from '../ports/workspace-usage-reader.port';
import { BillingEntitlementService } from './billing-entitlement.service';

const NOW = new Date('2026-11-09T10:00:00.000Z');
const PERIOD_START = new Date('2026-11-01T00:00:00.000Z');
const PERIOD_END = new Date('2026-12-01T00:00:00.000Z');

const freePlan = BillingPlan.create({
  id: 'plan-free',
  code: 'FREE',
  name: 'Free',
});
const plusPlan = BillingPlan.create({
  id: 'plan-plus',
  code: 'PLUS',
  name: 'Plus',
});

const featureDefinitions: Array<[BillingFeatureCode, BillingFeatureValueType]> =
  [
    [BillingFeatureCode.MAX_MEMBERS, BillingFeatureValueType.NUMBER],
    [BillingFeatureCode.MAX_TEAMSPACES, BillingFeatureValueType.NUMBER],
    [BillingFeatureCode.MAX_STORAGE_MB, BillingFeatureValueType.NUMBER],
    [BillingFeatureCode.MAX_FILE_SIZE_MB, BillingFeatureValueType.NUMBER],
    [BillingFeatureCode.PUBLIC_PAGE, BillingFeatureValueType.BOOLEAN],
    [BillingFeatureCode.AI_REQUESTS_MONTHLY, BillingFeatureValueType.NUMBER],
  ];

const features = featureDefinitions.map(([code, valueType]) =>
  BillingFeature.create({ id: `feature-${code}`, code, name: code, valueType }),
);

const planValues: Record<string, Record<string, number | boolean>> = {
  'plan-free': {
    MAX_MEMBERS: 5,
    MAX_TEAMSPACES: 1,
    MAX_STORAGE_MB: 500,
    MAX_FILE_SIZE_MB: 200,
    PUBLIC_PAGE: false,
    AI_REQUESTS_MONTHLY: 30,
  },
  'plan-plus': {
    MAX_MEMBERS: 25,
    MAX_TEAMSPACES: 10,
    MAX_STORAGE_MB: 10000,
    MAX_FILE_SIZE_MB: 1024,
    PUBLIC_PAGE: true,
    AI_REQUESTS_MONTHLY: 500,
  },
};

function planFeaturesOf(planId: string): BillingPlanFeature[] {
  return Object.entries(planValues[planId]).map(([code, value]) =>
    BillingPlanFeature.create({
      planId,
      featureId: `feature-${code}`,
      value,
    }),
  );
}

function plusSubscription(
  overrides: Partial<{
    workspaceId: string;
    planId: string;
    status: SubscriptionStatus;
    currentPeriodEnd: Date;
    cancelAtPeriodEnd: boolean;
  }> = {},
): WorkspaceSubscription {
  return WorkspaceSubscription.reconstitute({
    id: 'subscription-1',
    workspaceId: overrides.workspaceId ?? 'workspace-1',
    planId: overrides.planId ?? 'plan-plus',
    planPriceId: 'price-plus',
    provider: BillingProvider.STRIPE,
    status: overrides.status ?? SubscriptionStatus.ACTIVE,
    currentPeriodStart: PERIOD_START,
    currentPeriodEnd: overrides.currentPeriodEnd ?? PERIOD_END,
    cancelAtPeriodEnd: overrides.cancelAtPeriodEnd ?? false,
    canceledAt: null,
    providerCustomerId: null,
    providerSubscriptionId: null,
    createdAt: PERIOD_START,
    updatedAt: PERIOD_START,
  });
}

describe('BillingEntitlementService', () => {
  let service: BillingEntitlementService;
  let usage: WorkspaceUsage;

  const subscriptionRepository = {
    findByWorkspaceId: jest.fn(),
    findByWorkspaceIds: jest.fn(),
  };
  const planRepository = {
    findById: jest.fn((id: string) =>
      Promise.resolve(
        [freePlan, plusPlan].find((p) => p.getId() === id) ?? null,
      ),
    ),
    findByIds: jest.fn((ids: string[]) =>
      Promise.resolve(
        [freePlan, plusPlan].filter((p) => ids.includes(p.getId())),
      ),
    ),
    findByCode: jest.fn((code: string) =>
      Promise.resolve(code === 'FREE' ? freePlan : null),
    ),
  };
  const featureRepository = {
    findAll: jest.fn(() => Promise.resolve(features)),
  };
  const planFeatureRepository = {
    findByPlanId: jest.fn((planId: string) =>
      Promise.resolve(planFeaturesOf(planId)),
    ),
  };
  const usageReader = { getUsage: jest.fn(() => Promise.resolve(usage)) };
  const limitRequestRepository = {
    findGrantedLimits: jest.fn(() =>
      Promise.resolve(new Map<string, number>()),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: NOW });
    usage = { members: 2, teamspaces: 1, storageBytes: 0, aiRequests: 0 };
    limitRequestRepository.findGrantedLimits.mockResolvedValue(new Map());

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BillingEntitlementService,
        {
          provide: BILLING_TYPES.repositories.WorkspaceSubscriptionRepository,
          useValue: subscriptionRepository,
        },
        {
          provide: BILLING_TYPES.repositories.BillingPlanRepository,
          useValue: planRepository,
        },
        {
          provide: BILLING_TYPES.repositories.BillingFeatureRepository,
          useValue: featureRepository,
        },
        {
          provide: BILLING_TYPES.repositories.BillingPlanFeatureRepository,
          useValue: planFeatureRepository,
        },
        {
          provide: BILLING_TYPES.services.WorkspaceUsageReader,
          useValue: usageReader,
        },
        {
          provide: BILLING_TYPES.repositories.WorkspaceLimitRequestRepository,
          useValue: limitRequestRepository,
        },
      ],
    }).compile();

    service = module.get(BillingEntitlementService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses the paid plan and its billing period while the period is running', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(
      plusSubscription(),
    );

    const result = await service.getEntitlements('workspace-1');

    expect(result.plan.code).toBe('PLUS');
    expect(result.periodEnd).toEqual(PERIOD_END);
    expect(result.usagePeriod).toEqual({
      start: PERIOD_START,
      end: PERIOD_END,
    });
    expect(usageReader.getUsage).toHaveBeenCalledWith(
      'workspace-1',
      { start: PERIOD_START, end: PERIOD_END },
      NOW,
      undefined,
    );
  });

  it('keeps the paid plan during the 3-day grace period after the period ends', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(
      plusSubscription({
        status: SubscriptionStatus.PAST_DUE,
        currentPeriodEnd: new Date('2026-11-06T10:00:01.000Z'),
      }),
    );

    const result = await service.getEntitlements('workspace-1');

    expect(result.plan.code).toBe('PLUS');
  });

  it('falls back to FREE right at the period end when the plan is cancelled', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(
      plusSubscription({
        currentPeriodEnd: new Date('2026-11-09T09:59:59.000Z'),
        cancelAtPeriodEnd: true,
      }),
    );

    const result = await service.getEntitlements('workspace-1');

    expect(result.plan.code).toBe('FREE');
  });

  it('falls back to FREE and the calendar month once the grace period has ended', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(
      plusSubscription({
        status: SubscriptionStatus.PAST_DUE,
        currentPeriodEnd: new Date('2026-11-06T10:00:00.000Z'),
      }),
    );

    const result = await service.getEntitlements('workspace-1');

    expect(result.plan.code).toBe('FREE');
    expect(result.periodEnd).toBeNull();
    expect(result.usagePeriod).toEqual({
      start: new Date('2026-11-01T00:00:00.000Z'),
      end: new Date('2026-12-01T00:00:00.000Z'),
    });
  });

  it.each([SubscriptionStatus.CANCELED, SubscriptionStatus.EXPIRED])(
    'treats a %s subscription as FREE',
    async (status) => {
      subscriptionRepository.findByWorkspaceId.mockResolvedValue(
        plusSubscription({ status }),
      );

      const result = await service.getEntitlements('workspace-1');

      expect(result.plan.code).toBe('FREE');
    },
  );

  it('uses FREE when the workspace has no subscription row', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(null);

    const result = await service.getEntitlements('workspace-1');

    expect(result.plan.code).toBe('FREE');
  });

  it('reads limits from the database and reports usage in the limit unit', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(null);
    planValues['plan-free'].MAX_MEMBERS = 6;
    usage = {
      members: 3,
      teamspaces: 1,
      storageBytes: 5 * 1024 * 1024,
      aiRequests: 7,
    };

    const result = await service.getEntitlements('workspace-1');
    planValues['plan-free'].MAX_MEMBERS = 5;

    const byCode = Object.fromEntries(result.features.map((f) => [f.code, f]));
    expect(byCode.MAX_MEMBERS).toMatchObject({ limit: 6, usage: 3 });
    expect(byCode.MAX_STORAGE_MB).toMatchObject({ limit: 500, usage: 5 });
    expect(byCode.AI_REQUESTS_MONTHLY).toMatchObject({ limit: 30, usage: 7 });
    expect(byCode.PUBLIC_PAGE).toMatchObject({ limit: false, usage: null });
  });

  it('allows an action that stays within the limit', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(null);
    usage = { members: 4, teamspaces: 0, storageBytes: 0, aiRequests: 0 };

    await expect(
      service.assertWithinLimit('workspace-1', BillingFeatureCode.MAX_MEMBERS),
    ).resolves.toBeUndefined();
  });

  it('rejects an action that would exceed a numeric limit with the limit details', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(null);
    usage = { members: 5, teamspaces: 0, storageBytes: 0, aiRequests: 0 };

    const error = await service
      .assertWithinLimit('workspace-1', BillingFeatureCode.MAX_MEMBERS)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(403);
    expect((error as HttpException).getResponse()).toMatchObject({
      code: ErrorCode.WORKSPACE_LIMIT_EXCEEDED,
      details: { feature: 'MAX_MEMBERS', limit: 5, usage: 5 },
    });
  });

  it('rejects a disabled boolean feature and allows it on a plan that has it', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(null);
    await expect(
      service.assertWithinLimit('workspace-1', BillingFeatureCode.PUBLIC_PAGE),
    ).rejects.toBeInstanceOf(HttpException);

    subscriptionRepository.findByWorkspaceId.mockResolvedValue(
      plusSubscription(),
    );
    await expect(
      service.assertWithinLimit('workspace-1', BillingFeatureCode.PUBLIC_PAGE),
    ).resolves.toBeUndefined();
  });

  it('does not block a feature the plan has no value for', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(null);
    planFeatureRepository.findByPlanId.mockResolvedValueOnce(
      planFeaturesOf('plan-free').filter(
        (planFeature) =>
          planFeature.getFeatureId() !== 'feature-AI_REQUESTS_MONTHLY',
      ),
    );
    usage = { members: 0, teamspaces: 0, storageBytes: 0, aiRequests: 999 };

    await expect(
      service.assertWithinLimit(
        'workspace-1',
        BillingFeatureCode.AI_REQUESTS_MONTHLY,
      ),
    ).resolves.toBeUndefined();
  });

  it('raises a numeric limit to the amount granted for the current plan', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(
      plusSubscription(),
    );
    limitRequestRepository.findGrantedLimits.mockResolvedValueOnce(
      new Map([
        ['MAX_MEMBERS', 50],
        ['MAX_TEAMSPACES', 3],
        ['PUBLIC_PAGE', 99],
      ]),
    );

    const result = await service.getEntitlements('workspace-1');
    const limitOf = (code: string) =>
      result.features.find((feature) => feature.code === code)?.limit;

    expect(limitRequestRepository.findGrantedLimits).toHaveBeenCalledWith(
      'workspace-1',
      'plan-plus',
      undefined,
    );
    expect(limitOf('MAX_MEMBERS')).toBe(50);
    expect(limitOf('MAX_TEAMSPACES')).toBe(10);
    expect(limitOf('PUBLIC_PAGE')).toBe(true);
  });

  it('ignores a grant for a limit that can no longer be requested', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(
      plusSubscription(),
    );
    limitRequestRepository.findGrantedLimits.mockResolvedValueOnce(
      new Map([['MAX_FILE_SIZE_MB', 3000]]),
    );

    const result = await service.getEntitlements('workspace-1');

    expect(
      result.features.find((feature) => feature.code === 'MAX_FILE_SIZE_MB')
        ?.limit,
    ).toBe(1024);
  });

  it('blocks only past the granted limit', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(
      plusSubscription(),
    );
    usage = { members: 30, teamspaces: 1, storageBytes: 0, aiRequests: 0 };
    limitRequestRepository.findGrantedLimits.mockResolvedValue(
      new Map([['MAX_MEMBERS', 31]]),
    );

    await expect(
      service.assertWithinLimit('workspace-1', BillingFeatureCode.MAX_MEMBERS),
    ).resolves.toBeUndefined();
    await expect(
      service.assertWithinLimit(
        'workspace-1',
        BillingFeatureCode.MAX_MEMBERS,
        2,
      ),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('looks up grants for the plan the workspace falls back to', async () => {
    subscriptionRepository.findByWorkspaceId.mockResolvedValue(null);

    await service.getEntitlements('workspace-1');

    expect(limitRequestRepository.findGrantedLimits).toHaveBeenCalledWith(
      'workspace-1',
      'plan-free',
      undefined,
    );
  });

  describe('getPlans', () => {
    const subscriptions = [
      plusSubscription({ workspaceId: 'running' }),
      plusSubscription({ workspaceId: 'cancelled', cancelAtPeriodEnd: true }),
      plusSubscription({
        workspaceId: 'grace',
        status: SubscriptionStatus.PAST_DUE,
        currentPeriodEnd: new Date('2026-11-06T10:00:01.000Z'),
      }),
      plusSubscription({
        workspaceId: 'lapsed',
        status: SubscriptionStatus.PAST_DUE,
        currentPeriodEnd: new Date('2026-11-06T10:00:00.000Z'),
      }),
      plusSubscription({
        workspaceId: 'cancelled-ended',
        cancelAtPeriodEnd: true,
        currentPeriodEnd: NOW,
      }),
      plusSubscription({
        workspaceId: 'expired',
        status: SubscriptionStatus.EXPIRED,
      }),
    ];
    const workspaceIds = [
      ...subscriptions.map((subscription) => subscription.getWorkspaceId()),
      'never-subscribed',
    ];

    beforeEach(() => {
      subscriptionRepository.findByWorkspaceIds.mockResolvedValue(
        subscriptions,
      );
    });

    it('returns the plan in effect for each workspace', async () => {
      const plans = await service.getPlans(workspaceIds);

      expect(workspaceIds.map((id) => [id, plans.get(id)?.code])).toEqual([
        ['running', 'PLUS'],
        ['cancelled', 'PLUS'],
        ['grace', 'PLUS'],
        ['lapsed', 'FREE'],
        ['cancelled-ended', 'FREE'],
        ['expired', 'FREE'],
        ['never-subscribed', 'FREE'],
      ]);
      expect(plans.get('running')).toEqual({
        id: 'plan-plus',
        code: 'PLUS',
        name: 'Plus',
      });
    });

    it('agrees with getEntitlements', async () => {
      const plans = await service.getPlans(workspaceIds);

      for (const workspaceId of workspaceIds) {
        subscriptionRepository.findByWorkspaceId.mockResolvedValue(
          subscriptions.find((s) => s.getWorkspaceId() === workspaceId) ?? null,
        );
        const { plan } = await service.getEntitlements(workspaceId);
        expect(plans.get(workspaceId)).toEqual(plan);
      }
    });

    it('leaves out a workspace whose plan is missing instead of failing the list', async () => {
      subscriptionRepository.findByWorkspaceIds.mockResolvedValue([
        plusSubscription({ workspaceId: 'broken', planId: 'plan-gone' }),
      ]);

      const plans = await service.getPlans(['broken', 'free']);

      expect(plans.has('broken')).toBe(false);
      expect(plans.get('free')?.code).toBe('FREE');
    });

    it('reads nothing for an empty list', async () => {
      await expect(service.getPlans([])).resolves.toEqual(new Map());
      expect(subscriptionRepository.findByWorkspaceIds).not.toHaveBeenCalled();
      expect(planRepository.findByCode).not.toHaveBeenCalled();
    });
  });
});
