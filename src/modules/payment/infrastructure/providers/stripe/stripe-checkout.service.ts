import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

import type {
  ClosedStripeCheckout,
  CreateMarketplaceStripeCheckoutInput,
  CreateStripeCheckoutInput,
  StripeCheckoutPort,
  StripeCheckoutResult,
} from '../../../application/ports/stripe-checkout.port';

@Injectable()
export class StripeCheckoutService implements StripeCheckoutPort {
  private readonly stripe: Stripe;
  private readonly successUrl: string;
  private readonly cancelUrl: string;

  constructor(private readonly configService: ConfigService) {
    const secretKey = this.getRequiredConfig('STRIPE_SECRET_KEY');

    if (!secretKey.startsWith('sk_test_')) {
      throw new Error('Only Stripe test mode is allowed for this integration');
    }

    this.stripe = new Stripe(secretKey);

    this.successUrl = this.getRequiredConfig('STRIPE_CHECKOUT_SUCCESS_URL');

    this.cancelUrl = this.getRequiredConfig('STRIPE_CHECKOUT_CANCEL_URL');
  }

  async createCheckout(
    input: CreateStripeCheckoutInput,
  ): Promise<StripeCheckoutResult> {
    const session = await this.createOrReplaySession(input);

    if (!session.url) {
      throw new Error('Stripe Checkout Session URL is unavailable');
    }

    return {
      checkoutUrl: session.url,
      checkoutMethod: 'GET',
      checkoutFields: {},
    };
  }

  async closeCheckout(
    input: CreateStripeCheckoutInput,
  ): Promise<ClosedStripeCheckout> {
    const { id } = await this.createOrReplaySession(input);

    try {
      await this.stripe.checkout.sessions.expire(id);
      return 'EXPIRED';
    } catch (error) {
      const { status } = await this.stripe.checkout.sessions.retrieve(id);

      if (status === 'expired') return 'EXPIRED';
      if (status === 'complete') return 'COMPLETED';

      throw error;
    }
  }

  private createOrReplaySession(
    input: CreateStripeCheckoutInput,
  ): Promise<Stripe.Checkout.Session> {
    const metadata = {
      paymentOrderId: input.paymentOrderId,
      workspaceId: input.workspaceId,
      orderCode: input.orderCode,
    };

    return this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        payment_method_types: ['card'],

        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: input.currency.toLowerCase(),
              unit_amount: input.amount,
              product_data: {
                name: 'TaskManly subscription',
                description: `TaskManly billing order ${input.orderCode}`,
              },
            },
          },
        ],

        client_reference_id: input.paymentOrderId,
        metadata,

        payment_intent_data: {
          metadata,
        },

        success_url: this.buildResultUrl(this.successUrl, input, 'success'),

        cancel_url: this.buildResultUrl(this.cancelUrl, input, 'cancelled'),

        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
      },
      {
        idempotencyKey: `billing-checkout-result-v2:${input.paymentOrderId}`,
      },
    );
  }

  async createMarketplaceCheckout(
    input: CreateMarketplaceStripeCheckoutInput,
  ): Promise<StripeCheckoutResult> {
    const metadata = {
      purpose: 'MARKETPLACE_TEMPLATE_PURCHASE',
      purchaseId: input.purchaseId,
      templateId: input.templateId,
      orderCode: input.orderCode,
    };

    const successUrl = this.getRequiredConfig(
      'STRIPE_MARKETPLACE_CHECKOUT_SUCCESS_URL',
    );

    const cancelUrl = this.getRequiredConfig(
      'STRIPE_MARKETPLACE_CHECKOUT_CANCEL_URL',
    );

    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        payment_method_types: ['card'],

        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: input.currency.toLowerCase(),
              unit_amount: input.amount,
              product_data: {
                name: 'TaskManly Marketplace Template',
                description: `Template purchase ${input.orderCode}`,
              },
            },
          },
        ],

        client_reference_id: input.purchaseId,

        metadata,

        payment_intent_data: {
          metadata,
        },

        success_url: this.buildMarketplaceResultUrl(
          successUrl,
          input.purchaseId,
          'success',
        ),

        cancel_url: this.buildMarketplaceResultUrl(
          cancelUrl,
          input.purchaseId,
          'cancelled',
        ),

        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
      },
      {
        idempotencyKey: `marketplace-checkout-v1:${input.purchaseId}`,
      },
    );

    if (!session.url) {
      throw new Error('Marketplace Stripe Checkout URL is unavailable');
    }

    return {
      checkoutUrl: session.url,
      checkoutMethod: 'GET',
      checkoutFields: {},
    };
  }

  private buildResultUrl(
    baseUrl: string,
    input: CreateStripeCheckoutInput,
    status: 'success' | 'cancelled',
  ): string {
    const url = new URL(baseUrl);

    url.searchParams.set('paymentOrderId', input.paymentOrderId);
    url.searchParams.set('workspaceId', input.workspaceId);
    url.searchParams.set('status', status);

    return url
      .toString()
      .replace(/%7BCHECKOUT_SESSION_ID%7D/gi, '{CHECKOUT_SESSION_ID}');
  }

  private getRequiredConfig(key: string): string {
    const value = this.configService.get<string>(key)?.trim();

    if (!value) {
      throw new Error(`${key} is not configured`);
    }

    return value;
  }

  private buildMarketplaceResultUrl(
    baseUrl: string,
    purchaseId: string,
    status: 'success' | 'cancelled',
  ): string {
    const url = new URL(baseUrl);

    url.searchParams.set('purchaseId', purchaseId);
    url.searchParams.set('status', status);

    return url
      .toString()
      .replace(/%7BCHECKOUT_SESSION_ID%7D/gi, '{CHECKOUT_SESSION_ID}');
  }
}
