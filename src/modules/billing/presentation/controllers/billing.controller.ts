import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';

import { Auth } from 'src/common/decorator/auth.decorator';
import { Public } from 'src/common/decorator/public.decorator';
import {
  BillingRateLimit,
  PublicReadRateLimit,
  ReadRateLimit,
} from 'src/common/decorator/rate-limit.decorator';
import { RequirePermissions } from 'src/common/decorator/require-permissions.decorator';
import { ResponseMessage } from 'src/common/decorator/response-message.decorator';
import { WorkspaceContext } from 'src/common/decorator/workspace-context.decorator';
import { PERMISSIONS } from 'src/modules/permission/constants/permission.constant';
import type { IAuth } from 'src/types/auth';

import { CancelSubscriptionCommand } from '../../application/commands/subscription/cancel-subscription/cancel-subscription.command';
import { CancelSubscriptionHandler } from '../../application/commands/subscription/cancel-subscription/cancel-subscription.handler';
import { ResumeSubscriptionCommand } from '../../application/commands/subscription/resume-subscription/resume-subscription.command';
import { ResumeSubscriptionHandler } from '../../application/commands/subscription/resume-subscription/resume-subscription.handler';
import { CreateBillingCheckoutCommand } from '../../application/commands/checkout/create-billing-checkout/create-billing-checkout.command';
import { CreateBillingCheckoutHandler } from '../../application/commands/checkout/create-billing-checkout/create-billing-checkout.handler';
import { CreateBillingCheckoutRequestDto } from '../../application/dto/request/create-billing-checkout.request.dto';
import { GetBillingPaymentStatusRequestDto } from '../../application/dto/request/get-billing-payment-status.request.dto';
import { GetCheckoutQuoteRequestDto } from '../../application/dto/request/get-checkout-quote.request.dto';
import { CheckoutQuoteResponseDto } from '../../application/dto/response/checkout-quote.response.dto';
import { BillingPlanListResponseDto } from '../../application/dto/response/billing-plan-list.response.dto';
import type { WorkspaceEntitlementsResponseDto } from '../../application/dto/response/workspace-entitlements.response.dto';
import { CreateBillingCheckoutResponseDto } from '../../application/dto/response/create-billing-checkout.response.dto';
import { WorkspaceSubscriptionResponseDto } from '../../application/dto/response/workspace-subscription.response.dto';
import { GetWorkspaceEntitlementsHandler } from '../../application/queries/entitlement/get-workspace-entitlements/get-workspace-entitlements.handler';
import { GetWorkspaceEntitlementsQuery } from '../../application/queries/entitlement/get-workspace-entitlements/get-workspace-entitlements.query';
import { GetBillingPaymentStatusHandler } from '../../application/queries/payment/get-billing-payment-status/get-billing-payment-status.handler';
import { GetBillingPaymentStatusQuery } from '../../application/queries/payment/get-billing-payment-status/get-billing-payment-status.query';
import { GetCheckoutQuoteHandler } from '../../application/queries/plan/get-checkout-quote/get-checkout-quote.handler';
import { GetCheckoutQuoteQuery } from '../../application/queries/plan/get-checkout-quote/get-checkout-quote.query';
import { ListBillingPlansHandler } from '../../application/queries/plan/list-billing-plans/list-billing-plans.handler';
import { ListBillingPlansQuery } from '../../application/queries/plan/list-billing-plans/list-billing-plans.query';
import { GetWorkspaceSubscriptionHandler } from '../../application/queries/subscription/get-workspace-subscription/get-workspace-subscription.handler';
import { GetWorkspaceSubscriptionQuery } from '../../application/queries/subscription/get-workspace-subscription/get-workspace-subscription.query';
import { ListWorkspacePaymentOrdersHandler } from '../../application/queries/payment/list-workspace-payment-orders/list-workspace-payment-orders.handler';
import { ListWorkspacePaymentOrdersQuery } from '../../application/queries/payment/list-workspace-payment-orders/list-workspace-payment-orders.query';
import { CreateWorkspaceLimitRequestCommand } from '../../application/commands/limit-request/create-workspace-limit-request/create-workspace-limit-request.command';
import { CreateWorkspaceLimitRequestHandler } from '../../application/commands/limit-request/create-workspace-limit-request/create-workspace-limit-request.handler';
import { CreateWorkspaceLimitRequestRequestDto } from '../../application/dto/request/create-workspace-limit-request.request.dto';
import { ListWorkspaceLimitRequestsHandler } from '../../application/queries/limit-request/list-workspace-limit-requests/list-workspace-limit-requests.handler';
import { ListWorkspaceLimitRequestsQuery } from '../../application/queries/limit-request/list-workspace-limit-requests/list-workspace-limit-requests.query';
import { BILLING_TYPES } from '../../billing.types';
import type { WorkspaceLimitRequest } from '../../domain/repositories/workspace-limit-request.repository';
import type { PaymentOrderHistoryItem } from '../../domain/repositories/payment-order.repository';

@Controller('billing')
export class BillingController {
  constructor(
    @Inject(BILLING_TYPES.applications.ListBillingPlansHandler)
    private readonly listBillingPlansHandler: ListBillingPlansHandler,

    @Inject(BILLING_TYPES.applications.CreateBillingCheckoutHandler)
    private readonly createBillingCheckoutHandler: CreateBillingCheckoutHandler,

    @Inject(BILLING_TYPES.applications.GetBillingPaymentStatusHandler)
    private readonly getBillingPaymentStatusHandler: GetBillingPaymentStatusHandler,

    @Inject(BILLING_TYPES.applications.GetWorkspaceSubscriptionHandler)
    private readonly getWorkspaceSubscriptionHandler: GetWorkspaceSubscriptionHandler,

    @Inject(BILLING_TYPES.applications.ListWorkspacePaymentOrdersHandler)
    private readonly listWorkspacePaymentOrdersHandler: ListWorkspacePaymentOrdersHandler,

    @Inject(BILLING_TYPES.applications.CancelSubscriptionHandler)
    private readonly cancelSubscriptionHandler: CancelSubscriptionHandler,

    @Inject(BILLING_TYPES.applications.ResumeSubscriptionHandler)
    private readonly resumeSubscriptionHandler: ResumeSubscriptionHandler,

    @Inject(BILLING_TYPES.applications.GetWorkspaceEntitlementsHandler)
    private readonly getWorkspaceEntitlementsHandler: GetWorkspaceEntitlementsHandler,

    @Inject(BILLING_TYPES.applications.GetCheckoutQuoteHandler)
    private readonly getCheckoutQuoteHandler: GetCheckoutQuoteHandler,

    @Inject(BILLING_TYPES.applications.CreateWorkspaceLimitRequestHandler)
    private readonly createWorkspaceLimitRequestHandler: CreateWorkspaceLimitRequestHandler,

    @Inject(BILLING_TYPES.applications.ListWorkspaceLimitRequestsHandler)
    private readonly listWorkspaceLimitRequestsHandler: ListWorkspaceLimitRequestsHandler,

    private readonly configService: ConfigService,
  ) {}

  @Get('plans')
  @Public()
  @PublicReadRateLimit()
  @ResponseMessage('Get billing plans successfully')
  listPlans(): Promise<BillingPlanListResponseDto> {
    return this.listBillingPlansHandler.execute(new ListBillingPlansQuery());
  }

  @Get('workspaces/:workspaceId/subscription')
  @ReadRateLimit()
  @WorkspaceContext({
    source: 'param',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  @ResponseMessage('Get workspace subscription successfully')
  getWorkspaceSubscription(
    @Param('workspaceId') workspaceId: string,
  ): Promise<WorkspaceSubscriptionResponseDto> {
    return this.getWorkspaceSubscriptionHandler.execute(
      new GetWorkspaceSubscriptionQuery(workspaceId),
    );
  }

  @Post('workspaces/:workspaceId/subscription/cancel')
  @HttpCode(200)
  @BillingRateLimit()
  @WorkspaceContext({
    source: 'param',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_UPDATE)
  @ResponseMessage('Cancel workspace subscription at period end successfully')
  async cancelWorkspaceSubscription(
    @Param('workspaceId') workspaceId: string,
  ): Promise<WorkspaceSubscriptionResponseDto> {
    await this.cancelSubscriptionHandler.execute(
      new CancelSubscriptionCommand(workspaceId),
    );
    return this.getWorkspaceSubscriptionHandler.execute(
      new GetWorkspaceSubscriptionQuery(workspaceId),
    );
  }

  @Post('workspaces/:workspaceId/subscription/resume')
  @HttpCode(200)
  @BillingRateLimit()
  @WorkspaceContext({
    source: 'param',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_UPDATE)
  @ResponseMessage('Resume workspace subscription successfully')
  async resumeWorkspaceSubscription(
    @Param('workspaceId') workspaceId: string,
    @Auth() auth: IAuth,
  ): Promise<WorkspaceSubscriptionResponseDto> {
    await this.resumeSubscriptionHandler.execute(
      new ResumeSubscriptionCommand(workspaceId, auth.id),
    );
    return this.getWorkspaceSubscriptionHandler.execute(
      new GetWorkspaceSubscriptionQuery(workspaceId),
    );
  }

  @Get('workspaces/:workspaceId/entitlements')
  @ReadRateLimit()
  @WorkspaceContext({
    source: 'param',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  @ResponseMessage('Get workspace entitlements successfully')
  getWorkspaceEntitlements(
    @Param('workspaceId') workspaceId: string,
  ): Promise<WorkspaceEntitlementsResponseDto> {
    return this.getWorkspaceEntitlementsHandler.execute(
      new GetWorkspaceEntitlementsQuery(workspaceId),
    );
  }

  @Get('workspaces/:workspaceId/limit-requests')
  @ReadRateLimit()
  @WorkspaceContext({
    source: 'param',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_UPDATE)
  @ResponseMessage('Get workspace limit requests successfully')
  listWorkspaceLimitRequests(
    @Param('workspaceId') workspaceId: string,
  ): Promise<WorkspaceLimitRequest[]> {
    return this.listWorkspaceLimitRequestsHandler.execute(
      new ListWorkspaceLimitRequestsQuery(workspaceId),
    );
  }

  @Post('workspaces/:workspaceId/limit-requests')
  @BillingRateLimit()
  @WorkspaceContext({
    source: 'param',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_UPDATE)
  @ResponseMessage('Limit request sent successfully')
  createWorkspaceLimitRequest(
    @Param('workspaceId') workspaceId: string,
    @Body() body: CreateWorkspaceLimitRequestRequestDto,
    @Auth() auth: IAuth,
  ): Promise<WorkspaceLimitRequest> {
    return this.createWorkspaceLimitRequestHandler.execute(
      new CreateWorkspaceLimitRequestCommand(
        workspaceId,
        auth.id,
        body.featureCode,
        body.requestedAmount,
        body.reason,
      ),
    );
  }

  @Get('workspaces/:workspaceId/payment-orders')
  @ReadRateLimit()
  @WorkspaceContext({
    source: 'param',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_UPDATE)
  @ResponseMessage('Get workspace payment history successfully')
  listWorkspacePaymentOrders(
    @Param('workspaceId') workspaceId: string,
  ): Promise<PaymentOrderHistoryItem[]> {
    return this.listWorkspacePaymentOrdersHandler.execute(
      new ListWorkspacePaymentOrdersQuery(workspaceId),
    );
  }

  @Get('workspaces/:workspaceId/checkout-quote')
  @ReadRateLimit()
  @WorkspaceContext({
    source: 'param',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_UPDATE)
  @ResponseMessage('Get checkout quote successfully')
  getCheckoutQuote(
    @Param('workspaceId') workspaceId: string,
    @Query() dto: GetCheckoutQuoteRequestDto,
  ): Promise<CheckoutQuoteResponseDto> {
    return this.getCheckoutQuoteHandler.execute(
      new GetCheckoutQuoteQuery(workspaceId, dto.planPriceId),
    );
  }

  @Post('checkout')
  @BillingRateLimit()
  @WorkspaceContext({
    source: 'body',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_UPDATE)
  @ResponseMessage('Create billing checkout successfully')
  createCheckout(
    @Body() dto: CreateBillingCheckoutRequestDto,
    @Auth() auth: IAuth,
  ): Promise<CreateBillingCheckoutResponseDto> {
    return this.createBillingCheckoutHandler.execute(
      new CreateBillingCheckoutCommand(
        dto.workspaceId,
        dto.planPriceId,
        auth.id,
      ),
    );
  }

  @Post('payment-status')
  @HttpCode(200)
  @WorkspaceContext({
    source: 'body',
    key: 'workspaceId',
  })
  @RequirePermissions(PERMISSIONS.WORKSPACE_UPDATE)
  @ResponseMessage('Get billing payment status successfully')
  getPaymentStatus(@Body() dto: GetBillingPaymentStatusRequestDto) {
    return this.getBillingPaymentStatusHandler.execute(
      new GetBillingPaymentStatusQuery(dto.workspaceId, dto.paymentOrderId),
    );
  }

  @Get('payment-return')
  @Public()
  @PublicReadRateLimit()
  paymentReturn(
    @Query('paymentOrderId') paymentOrderId: unknown,
    @Query('workspaceId') workspaceId: unknown,
    @Query('status') status: unknown,
    @Res() response: Response,
  ): void {
    const baseUrl = this.configService
      .getOrThrow<string>('BILLING_FRONTEND_RESULT_URL')
      .trim();

    const url = new URL(baseUrl);

    if (typeof paymentOrderId === 'string') {
      url.searchParams.set('paymentOrderId', paymentOrderId);
    }

    if (typeof workspaceId === 'string') {
      url.searchParams.set('workspaceId', workspaceId);
    }

    if (
      typeof status === 'string' &&
      ['success', 'error', 'cancelled'].includes(status)
    ) {
      url.searchParams.set('status', status);
    }

    response.setHeader('Cache-Control', 'no-store');
    response.redirect(303, url.toString());
  }
}
