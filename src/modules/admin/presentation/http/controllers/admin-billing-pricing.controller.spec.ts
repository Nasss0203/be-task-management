import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { SYSTEM_ROLES_KEY } from 'src/common/decorator/require-system-roles.decorator';
import { SystemRole } from 'src/modules/identity/identity.types';
import request from 'supertest';

import { ADMIN_TYPES } from '../../../admin.types';
import { ADMIN_PERMISSIONS } from '../../../domain/permissions/admin-permission-code';
import { ADMIN_PERMISSIONS_KEY } from '../decorators/require-admin-permissions.decorator';
import { AdminPermissionGuard } from '../guards/admin-permission.guard';
import { AdminBillingController } from './admin-billing.controller';

describe('admin billing plan pricing API', () => {
  const planId = '11111111-1111-4111-8111-111111111111';
  const path = `/admin/billing/plans/${planId}/pricing`;
  const valid = {
    monthlyPriceId: '22222222-2222-4222-8222-222222222222',
    yearlyPriceId: '33333333-3333-4333-8333-333333333333',
    monthlyAmount: 120000,
    yearlyDiscountBps: 2000,
  };
  const execute = jest.fn().mockResolvedValue({ id: planId });
  const listPlans = jest.fn().mockResolvedValue({ items: [] });
  const canActivate = jest.fn();
  let app: INestApplication<Server>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AdminBillingController],
    })
      .useMocker((token) => {
        if (
          token ===
          ADMIN_TYPES.applications.UpdateAdminBillingPlanPricingHandler
        )
          return { execute };
        if (token === ADMIN_TYPES.applications.ListAdminBillingPlansHandler)
          return { execute: listPlans };
        return {};
      })
      .overrideGuard(AdminPermissionGuard)
      .useValue({ canActivate })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.use((req: { user?: unknown }, _res: unknown, next: () => void) => {
      req.user = { id: 'admin-1' };
      next();
    });
    await app.init();
  });

  beforeEach(() => {
    execute.mockClear();
    listPlans.mockClear();
    canActivate.mockReturnValue(true);
  });

  afterAll(() => app.close());

  it('passes valid pricing to the handler', async () => {
    await request(app.getHttpServer()).put(path).send(valid).expect(200);

    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ planId, ...valid }),
    );
  });

  it.each([
    [{ monthlyAmount: 0 }],
    [{ monthlyAmount: -1000 }],
    [{ monthlyAmount: 1000.5 }],
    [{ monthlyAmount: 99500 }],
    [{ monthlyAmount: 1000001000 }],
    [{ monthlyAmount: '120000' }],
    [{ yearlyDiscountBps: -1 }],
    [{ yearlyDiscountBps: 9001 }],
    [{ yearlyDiscountBps: 16.67 }],
    [{ yearlyDiscountBps: null }],
    [{ monthlyPriceId: 'old' }],
    [{ yearlyPriceId: undefined }],
    [{ yearlyAmount: 1 }],
  ])('rejects %p', async (change) => {
    await request(app.getHttpServer())
      .put(path)
      .send({ ...valid, ...change })
      .expect(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it('stops users without permission', async () => {
    canActivate.mockReturnValue(false);

    await request(app.getHttpServer()).put(path).send(valid).expect(403);
    expect(execute).not.toHaveBeenCalled();
  });

  it('requires a super admin who can update billing', () => {
    const target = Object.getOwnPropertyDescriptor(
      AdminBillingController.prototype,
      'updatePlanPricing',
    )!.value as object;

    expect(Reflect.getMetadata(SYSTEM_ROLES_KEY, target)).toEqual([
      SystemRole.SUPER_ADMIN,
    ]);
    expect(Reflect.getMetadata(ADMIN_PERMISSIONS_KEY, target)).toEqual([
      ADMIN_PERMISSIONS.BILLING_UPDATE,
    ]);
  });

  it('no longer updates one price at a time', async () => {
    await request(app.getHttpServer())
      .post(
        `/admin/billing/plans/${planId}/prices/${valid.monthlyPriceId}/versions`,
      )
      .send({ amount: 120000 })
      .expect(404);
  });

  it('no longer filters plans by provider', async () => {
    await request(app.getHttpServer())
      .get('/admin/billing/plans?provider=STRIPE')
      .expect(400);
    await request(app.getHttpServer())
      .get('/admin/billing/plans?billingInterval=YEARLY')
      .expect(200);
    expect(listPlans).toHaveBeenCalledTimes(1);
  });
});
