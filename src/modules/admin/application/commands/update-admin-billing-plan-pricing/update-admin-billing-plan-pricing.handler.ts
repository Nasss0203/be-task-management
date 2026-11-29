import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { ADMIN_TYPES } from '../../../admin.types';
import { AdminBillingPlanDetailResponseDto } from '../../dto/response/admin-billing-plan-detail.response.dto';
import type { AdminBillingPlanReader } from '../../ports/admin-billing-plan-reader.port';
import type { AdminBillingPlanWriter } from '../../ports/admin-billing-plan-writer.port';
import { UpdateAdminBillingPlanPricingCommand } from './update-admin-billing-plan-pricing.command';

@Injectable()
export class UpdateAdminBillingPlanPricingHandler {
  constructor(
    @Inject(ADMIN_TYPES.ports.BillingPlanReader)
    private readonly billingPlanReader: AdminBillingPlanReader,

    @Inject(ADMIN_TYPES.ports.BillingPlanWriter)
    private readonly billingPlanWriter: AdminBillingPlanWriter,
  ) {}

  async execute(
    command: UpdateAdminBillingPlanPricingCommand,
  ): Promise<AdminBillingPlanDetailResponseDto> {
    const result = await this.billingPlanWriter.updatePricing({ ...command });

    if (result === 'PLAN_NOT_FOUND') {
      throw new NotFoundException('Billing plan not found');
    }

    if (result === 'CONFLICT') {
      throw new ConflictException(
        'Plan prices have changed or are incomplete. Reload and try again',
      );
    }

    if (result === 'UNCHANGED') {
      throw new BadRequestException(
        'New pricing must be different from the current pricing',
      );
    }

    const updatedPlan = await this.billingPlanReader.getPlanById(
      command.planId,
    );

    if (!updatedPlan) {
      throw new NotFoundException('Billing plan not found');
    }

    return new AdminBillingPlanDetailResponseDto(updatedPlan);
  }
}
