import { Inject, Injectable } from '@nestjs/common';
import { BillingInterval } from 'src/modules/billing/domain/constants/billing-interval.constant';
import {
  calculateYearlyAmount,
  PLAN_PRICING_CURRENCY,
} from 'src/modules/billing/domain/plan-pricing';
import {
  ADMIN_CHANGE_NOTIFIER,
  type AdminChangeNotifier,
} from 'src/shared/application/ports/realtime-publisher.port';
import { DataSource, EntityManager } from 'typeorm';

import type {
  AdminBillingPlanWriter,
  UpdateAdminBillingPlanInput,
  UpdateAdminBillingPlanPricingInput,
  UpdateAdminBillingPlanPricingResult,
} from '../../../../application/ports/admin-billing-plan-writer.port';
import { readReturningRows } from '../read-returning-rows';
import { insertAdminAction } from './typeorm-admin-action.recorder';

interface BillingPlanPricingRow {
  code: string;
  yearlyDiscountBps: number;
}

interface ActiveBillingPlanPriceRow {
  id: string;
  billingInterval: BillingInterval;
  amount: string;
}

@Injectable()
export class TypeOrmAdminBillingPlanWriter implements AdminBillingPlanWriter {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(ADMIN_CHANGE_NOTIFIER)
    private readonly adminChanges: AdminChangeNotifier,
  ) {}

  async updatePlan(input: UpdateAdminBillingPlanInput): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const updateResult: unknown = await manager.query(
        `
          UPDATE billing_plans
          SET
            name = $2,
            description = $3,
            is_active = $4,
            is_public = $5,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
          RETURNING id
        `,
        [
          input.planId,
          input.name,
          input.description,
          input.isActive,
          input.isPublic,
        ],
      );

      if (readReturningRows<{ id: string }>(updateResult).length === 0) {
        return false;
      }

      for (const feature of input.features) {
        await manager.query(
          `
            INSERT INTO billing_plan_features (
              id,
              plan_id,
              feature_id,
              value,
              created_at,
              updated_at
            )
            VALUES (
              uuid_generate_v4(),
              $1,
              $2,
              $3::jsonb,
              CURRENT_TIMESTAMP,
              CURRENT_TIMESTAMP
            )
            ON CONFLICT (plan_id, feature_id)
            DO UPDATE SET
              value = EXCLUDED.value,
              updated_at = CURRENT_TIMESTAMP
          `,
          [input.planId, feature.featureId, JSON.stringify(feature.value)],
        );
      }

      await insertAdminAction(manager, {
        actor: input.actor,
        action: 'BILLING_PLAN_UPDATED',
        targetType: 'BILLING_PLAN',
        targetId: input.planId,
        changes: input.changes,
      });

      this.notifyChanged();
      return true;
    });
  }

  async updatePricing(
    input: UpdateAdminBillingPlanPricingInput,
  ): Promise<UpdateAdminBillingPlanPricingResult> {
    return this.dataSource.transaction(async (manager) => {
      const [plan] = await manager.query<BillingPlanPricingRow[]>(
        `
          SELECT code, yearly_discount_bps AS "yearlyDiscountBps"
          FROM billing_plans
          WHERE id = $1
          FOR UPDATE
        `,
        [input.planId],
      );

      if (!plan) {
        return 'PLAN_NOT_FOUND';
      }

      const activePrices = await manager.query<ActiveBillingPlanPriceRow[]>(
        `
          SELECT
            id,
            billing_interval AS "billingInterval",
            amount
          FROM billing_plan_prices
          WHERE plan_id = $1
            AND currency = $2
            AND is_active = TRUE
        `,
        [input.planId, PLAN_PRICING_CURRENCY],
      );

      const monthly = activePrices.find(
        (price) => price.billingInterval === BillingInterval.MONTHLY,
      );
      const yearly = activePrices.find(
        (price) => price.billingInterval === BillingInterval.YEARLY,
      );

      if (
        plan.code === 'FREE' ||
        activePrices.length !== 2 ||
        monthly?.id !== input.monthlyPriceId ||
        yearly?.id !== input.yearlyPriceId
      ) {
        return 'CONFLICT';
      }

      const yearlyAmount = calculateYearlyAmount(
        input.monthlyAmount,
        input.yearlyDiscountBps,
      );

      if (
        Number(monthly.amount) === input.monthlyAmount &&
        Number(yearly.amount) === yearlyAmount &&
        plan.yearlyDiscountBps === input.yearlyDiscountBps
      ) {
        return 'UNCHANGED';
      }

      const monthlyPriceId = await this.replacePrice(
        manager,
        input.planId,
        monthly,
        input.monthlyAmount,
      );
      const yearlyPriceId = await this.replacePrice(
        manager,
        input.planId,
        yearly,
        yearlyAmount,
      );

      await manager.query(
        `
          UPDATE billing_plans
          SET
            yearly_discount_bps = $2,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
        `,
        [input.planId, input.yearlyDiscountBps],
      );

      await insertAdminAction(manager, {
        actor: input.actor,
        action: 'BILLING_PRICE_VERSION_CREATED',
        targetType: 'BILLING_PLAN',
        targetId: input.planId,
        changes: {
          currency: PLAN_PRICING_CURRENCY,
          monthlyAmount: {
            from: Number(monthly.amount),
            to: input.monthlyAmount,
          },
          yearlyDiscountBps: {
            from: plan.yearlyDiscountBps,
            to: input.yearlyDiscountBps,
          },
          yearlyAmount: { from: Number(yearly.amount), to: yearlyAmount },
          monthlyPriceId: { from: monthly.id, to: monthlyPriceId },
          yearlyPriceId: { from: yearly.id, to: yearlyPriceId },
        },
      });

      this.notifyChanged();
      return 'UPDATED';
    });
  }

  private notifyChanged(): void {
    this.adminChanges.notify('billing');
    this.adminChanges.notify('security');
  }

  private async replacePrice(
    manager: EntityManager,
    planId: string,
    current: ActiveBillingPlanPriceRow,
    amount: number,
  ): Promise<string> {
    if (Number(current.amount) === amount) {
      return current.id;
    }

    await manager.query(
      `
        UPDATE billing_plan_prices
        SET
          is_active = FALSE,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
      `,
      [current.id],
    );

    const [created] = await manager.query<Array<{ id: string }>>(
      `
        INSERT INTO billing_plan_prices (
          id,
          plan_id,
          billing_interval,
          currency,
          amount,
          is_active,
          created_at,
          updated_at
        )
        VALUES (
          uuid_generate_v4(),
          $1,
          $2,
          $3,
          $4,
          TRUE,
          CURRENT_TIMESTAMP,
          CURRENT_TIMESTAMP
        )
        RETURNING id
      `,
      [planId, current.billingInterval, PLAN_PRICING_CURRENCY, String(amount)],
    );

    return created.id;
  }
}
