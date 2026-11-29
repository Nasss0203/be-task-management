import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

import { StripeCheckoutService } from './stripe/stripe-checkout.service';
import { StripeWebhookService } from './stripe/stripe-webhook.service';

// Synthetic credentials only; checkout HTTP calls are intercepted below.
const configValues = {
  STRIPE_SECRET_KEY: 'sk_test_local_refactor',
  STRIPE_WEBHOOK_SECRET: 'whsec_local_refactor',
  STRIPE_CHECKOUT_SUCCESS_URL:
    'https://example.test/result?session_id={CHECKOUT_SESSION_ID}',
  STRIPE_CHECKOUT_CANCEL_URL: 'https://example.test/result',
  BILLING_FRONTEND_RESULT_URL: 'https://example.test/result',
};

describe('Payment gateway adapters', () => {
  const config = new ConfigService(configValues);
  const input = {
    paymentOrderId: 'order-1',
    workspaceId: 'workspace-1',
    orderCode: `TM${'A'.repeat(32)}`,
    amount: 99000,
    currency: 'VND',
    expiresAt: new Date('2026-10-12T05:00:00Z'),
  };

  afterEach(() => jest.restoreAllMocks());

  it('preserves Stripe checkout metadata, amount, expiry and idempotency key', async () => {
    const service = new StripeCheckoutService(config);
    const client = (service as unknown as { stripe: Stripe }).stripe;
    const create = jest
      .spyOn(client.checkout.sessions, 'create')
      .mockResolvedValue({
        url: 'https://example.test/checkout',
      } as Stripe.Response<Stripe.Checkout.Session>);

    expect(await service.createCheckout(input)).toEqual({
      checkoutUrl: 'https://example.test/checkout',
      checkoutMethod: 'GET',
      checkoutFields: {},
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'payment',
        payment_method_types: ['card'],
        client_reference_id: input.paymentOrderId,
        metadata: {
          paymentOrderId: input.paymentOrderId,
          workspaceId: input.workspaceId,
          orderCode: input.orderCode,
        },
        expires_at: Math.floor(input.expiresAt.getTime() / 1000),
        success_url: expect.stringContaining('{CHECKOUT_SESSION_ID}'),
        cancel_url: expect.stringContaining('status=cancelled'),
        line_items: [
          expect.objectContaining({
            quantity: 1,
            price_data: expect.objectContaining({
              currency: 'vnd',
              unit_amount: input.amount,
              product_data: {
                name: 'TaskManly subscription',
                description: `TaskManly billing order ${input.orderCode}`,
              },
            }),
          }),
        ],
      }),
      { idempotencyKey: `billing-checkout-result-v2:${input.paymentOrderId}` },
    );
  });

  it('rejects a Stripe checkout without a URL', async () => {
    const service = new StripeCheckoutService(config);
    const client = (service as unknown as { stripe: Stripe }).stripe;
    jest.spyOn(client.checkout.sessions, 'create').mockResolvedValue({
      url: null,
    } as Stripe.Response<Stripe.Checkout.Session>);
    await expect(service.createCheckout(input)).rejects.toThrow(
      'URL is unavailable',
    );
  });

  it.each([StripeCheckoutService, StripeWebhookService])(
    'rejects live Stripe credentials in %p',
    (Service) => {
      expect(
        () =>
          new Service(
            new ConfigService({
              ...configValues,
              STRIPE_SECRET_KEY: 'sk_live_local',
            }),
          ),
      ).toThrow();
    },
  );

  it('verifies Stripe signatures against the exact raw body and rejects live events', () => {
    const service = new StripeWebhookService(config);
    const event = {
      id: 'evt_local',
      type: 'checkout.session.completed',
      livemode: false,
      data: { object: {} },
    };
    const rawBody = Buffer.from(JSON.stringify(event));
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload: rawBody.toString(),
      secret: configValues.STRIPE_WEBHOOK_SECRET,
    });
    expect(service.verifyAndParse(rawBody, signature)).toEqual(event);
    expect(() =>
      service.verifyAndParse(Buffer.from(`${rawBody.toString()} `), signature),
    ).toThrow('Invalid Stripe webhook signature');
    expect(() => service.verifyAndParse(rawBody)).toThrow(
      'Missing Stripe webhook signature',
    );
    const liveBody = JSON.stringify({ ...event, livemode: true });
    const liveSignature = Stripe.webhooks.generateTestHeaderString({
      payload: liveBody,
      secret: configValues.STRIPE_WEBHOOK_SECRET,
    });
    expect(() =>
      service.verifyAndParse(Buffer.from(liveBody), liveSignature),
    ).toThrow('Live Stripe webhook');
  });
});
