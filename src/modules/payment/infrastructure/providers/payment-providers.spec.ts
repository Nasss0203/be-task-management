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

  describe('closing a checkout', () => {
    const openSession = (
      expire: () => Promise<unknown>,
      status?: Stripe.Checkout.Session.Status,
    ) => {
      const service = new StripeCheckoutService(config);
      const { sessions } = (service as unknown as { stripe: Stripe }).stripe
        .checkout;
      return {
        service,
        create: jest
          .spyOn(sessions, 'create')
          .mockResolvedValue({ id: 'cs_1' } as never),
        expire: jest
          .spyOn(sessions, 'expire')
          .mockImplementation(expire as never),
        retrieve: jest
          .spyOn(sessions, 'retrieve')
          .mockResolvedValue({ status } as never),
      };
    };
    const refuse = () => Promise.reject(new Error('Stripe refused'));

    it('finds the session with the original request and expires it', async () => {
      const { service, create, expire, retrieve } = openSession(() =>
        Promise.resolve({}),
      );
      await service.createCheckout(input).catch(() => undefined);

      await expect(service.closeCheckout(input)).resolves.toBe('EXPIRED');

      expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
      expect(expire).toHaveBeenCalledWith('cs_1');
      expect(retrieve).not.toHaveBeenCalled();
    });

    it.each([
      ['expired', 'EXPIRED'],
      ['complete', 'COMPLETED'],
    ] as const)(
      'reports a session that is already %s',
      async (status, outcome) => {
        const { service } = openSession(refuse, status);

        await expect(service.closeCheckout(input)).resolves.toBe(outcome);
      },
    );

    it('fails when the session stays open', async () => {
      const { service } = openSession(refuse, 'open');

      await expect(service.closeCheckout(input)).rejects.toThrow(
        'Stripe refused',
      );
    });

    it('fails when the session cannot be found', async () => {
      const { service, create, expire } = openSession(refuse);
      create.mockRejectedValue(new Error('Stripe is down'));

      await expect(service.closeCheckout(input)).rejects.toThrow(
        'Stripe is down',
      );
      expect(expire).not.toHaveBeenCalled();
    });
  });

  describe('marketplace checkout', () => {
    const purchase = {
      purchaseId: 'purchase-1',
      templateId: 'template-1',
      orderCode: `TP${'A'.repeat(32)}`,
      amount: 120000,
      currency: 'VND' as const,
      expiresAt: new Date('2026-10-12T05:00:30Z'),
    };
    const marketplaceConfig = new ConfigService({
      ...configValues,
      STRIPE_MARKETPLACE_CHECKOUT_SUCCESS_URL:
        'https://example.test/purchase?session_id={CHECKOUT_SESSION_ID}',
      STRIPE_MARKETPLACE_CHECKOUT_CANCEL_URL: 'https://example.test/purchase',
    });

    function createWith(settings: ConfigService, url: string | null) {
      const service = new StripeCheckoutService(settings);
      const client = (service as unknown as { stripe: Stripe }).stripe;
      const create = jest
        .spyOn(client.checkout.sessions, 'create')
        .mockResolvedValue({ url } as Stripe.Response<Stripe.Checkout.Session>);
      return { service, create };
    }

    it('sends the metadata, amount and key that the webhook relies on', async () => {
      const { service, create } = createWith(
        marketplaceConfig,
        'https://example.test/pay',
      );

      await expect(
        service.createMarketplaceCheckout(purchase),
      ).resolves.toMatchObject({ checkoutUrl: 'https://example.test/pay' });

      const metadata = {
        purpose: 'MARKETPLACE_TEMPLATE_PURCHASE',
        purchaseId: 'purchase-1',
        templateId: 'template-1',
        orderCode: purchase.orderCode,
      };
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'payment',
          payment_method_types: ['card'],
          client_reference_id: 'purchase-1',
          metadata,
          payment_intent_data: { metadata },
          expires_at: purchase.expiresAt.getTime() / 1000,
          success_url:
            'https://example.test/purchase?session_id={CHECKOUT_SESSION_ID}&purchaseId=purchase-1&status=success',
          cancel_url:
            'https://example.test/purchase?purchaseId=purchase-1&status=cancelled',
        }),
        { idempotencyKey: 'marketplace-checkout-v1:purchase-1' },
      );
      const [params] = create.mock.calls[0] as unknown as [
        Stripe.Checkout.SessionCreateParams,
      ];
      expect(params.line_items).toEqual([
        expect.objectContaining({
          quantity: 1,
          price_data: expect.objectContaining({
            currency: 'vnd',
            unit_amount: 120000,
          }) as unknown,
        }),
      ]);
    });

    it('stops when Stripe returns no URL or the return URLs are missing', async () => {
      await expect(
        createWith(marketplaceConfig, null).service.createMarketplaceCheckout(
          purchase,
        ),
      ).rejects.toThrow('URL is unavailable');

      const missing = createWith(config, 'https://example.test/pay');
      await expect(
        missing.service.createMarketplaceCheckout(purchase),
      ).rejects.toThrow(
        'STRIPE_MARKETPLACE_CHECKOUT_SUCCESS_URL is not configured',
      );
      expect(missing.create).not.toHaveBeenCalled();
    });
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
