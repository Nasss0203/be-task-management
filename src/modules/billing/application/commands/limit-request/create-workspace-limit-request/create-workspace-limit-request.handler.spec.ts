import { BadRequestException, ConflictException } from '@nestjs/common';

import { BillingFeatureCode } from '../../../../domain/constants/billing-feature-code.constant';
import { BillingFeatureValueType } from '../../../../domain/constants/billing-feature-value-type.constant';
import { BillingFeature } from '../../../../domain/entities/billing-feature.entity';
import { BillingPlanFeature } from '../../../../domain/entities/billing-plan-feature.entity';
import { BillingPlan } from '../../../../domain/entities/billing-plan.entity';
import { CreateWorkspaceLimitRequestCommand } from './create-workspace-limit-request.command';
import { CreateWorkspaceLimitRequestHandler } from './create-workspace-limit-request.handler';

const memberFeature = BillingFeature.create({
  id: 'feature-members',
  code: BillingFeatureCode.MAX_MEMBERS,
  name: 'Members',
  valueType: BillingFeatureValueType.NUMBER,
});
const plans = [
  BillingPlan.create({ id: 'plan-free', code: 'FREE', name: 'Free' }),
  BillingPlan.create({ id: 'plan-plus', code: 'PLUS', name: 'Plus' }),
];

function memberLimits(free: number, plus: number): BillingPlanFeature[] {
  return [
    BillingPlanFeature.create({
      planId: 'plan-free',
      featureId: memberFeature.getId(),
      value: free,
    }),
    BillingPlanFeature.create({
      planId: 'plan-plus',
      featureId: memberFeature.getId(),
      value: plus,
    }),
  ];
}

describe('CreateWorkspaceLimitRequestHandler', () => {
  const entitlementService = { getEntitlements: jest.fn() };
  const planRepository = { findActivePublic: jest.fn() };
  const featureRepository = { findAll: jest.fn() };
  const planFeatureRepository = { findByPlanIds: jest.fn() };
  const limitRequestRepository = { createPending: jest.fn() };
  const realtime = {
    publish: jest.fn(),
    evict: jest.fn(),
    revalidateUser: jest.fn(),
    revalidateRoom: jest.fn(),
  };
  const handler = new CreateWorkspaceLimitRequestHandler(
    entitlementService as never,
    planRepository as never,
    featureRepository as never,
    planFeatureRepository as never,
    limitRequestRepository as never,
    realtime,
  );

  const command = (requestedAmount = 40) =>
    new CreateWorkspaceLimitRequestCommand(
      'workspace-1',
      'owner-1',
      BillingFeatureCode.MAX_MEMBERS,
      requestedAmount,
      'Hiring 15 people next month',
    );

  beforeEach(() => {
    jest.clearAllMocks();
    entitlementService.getEntitlements.mockResolvedValue({
      features: [{ code: 'MAX_MEMBERS', limit: 25 }],
    });
    planRepository.findActivePublic.mockResolvedValue(plans);
    featureRepository.findAll.mockResolvedValue([memberFeature]);
    planFeatureRepository.findByPlanIds.mockResolvedValue(memberLimits(5, 25));
  });

  it('creates a pending request when no plan offers more', async () => {
    const created = { id: 'request-1', status: 'PENDING' };
    limitRequestRepository.createPending.mockResolvedValue(created);

    await expect(handler.execute(command())).resolves.toBe(created);
    expect(realtime.publish).toHaveBeenCalledTimes(1);
    expect(realtime.publish).toHaveBeenCalledWith('admin', {
      type: 'admin.changed',
      payload: { kind: 'limit-requests' },
    });
    expect(limitRequestRepository.createPending).toHaveBeenCalledWith({
      workspaceId: 'workspace-1',
      featureCode: BillingFeatureCode.MAX_MEMBERS,
      requestedAmount: 40,
      reason: 'Hiring 15 people next month',
      requestedBy: 'owner-1',
    });
  });

  it('rejects with 400 while a higher plan still has more of the limit', async () => {
    entitlementService.getEntitlements.mockResolvedValue({
      features: [{ code: 'MAX_MEMBERS', limit: 5 }],
    });

    await expect(handler.execute(command())).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(limitRequestRepository.createPending).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('rejects with 400 when the amount is not above the current limit', async () => {
    await expect(handler.execute(command(25))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(limitRequestRepository.createPending).not.toHaveBeenCalled();
    expect(realtime.publish).not.toHaveBeenCalled();
  });

  it('compares against the limit already raised by an earlier grant', async () => {
    entitlementService.getEntitlements.mockResolvedValue({
      features: [{ code: 'MAX_MEMBERS', limit: 50 }],
    });

    await expect(handler.execute(command(40))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects with 409 when a request for the limit is already pending', async () => {
    limitRequestRepository.createPending.mockResolvedValue(null);

    await expect(handler.execute(command())).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(realtime.publish).not.toHaveBeenCalled();
  });
});
