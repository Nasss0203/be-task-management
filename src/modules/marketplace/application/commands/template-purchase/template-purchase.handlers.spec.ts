import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { TemplatePurchaseEligibilityService } from 'src/modules/marketplace/application/services/template-purchase-eligibility.service';
import { TemplatePurchaseSettlementService } from 'src/modules/marketplace/application/services/template-purchase-settlement.service';
import { TemplateEntitlement } from 'src/modules/marketplace/domain/aggregates/template-entitlement/template-entitlement.aggregate';
import { TemplateListingAggregate } from 'src/modules/marketplace/domain/aggregates/template-listing/template-listing.aggregate';
import {
  TemplatePurchase,
  TemplatePurchaseProvider,
  TemplatePurchaseStatus,
} from 'src/modules/marketplace/domain/aggregates/template-purchase/template-purchase.aggregate';
import { MarketplaceWebhookStatus } from 'src/modules/marketplace/domain/constants/marketplace-webhook-status.constant';
import { MarketplaceWebhookEvent } from 'src/modules/marketplace/domain/entities/marketplace-webhook-event.entity';
import { TemplateEntitlementSource } from 'src/modules/marketplace/domain/enums/template-entitlement-source.enum';
import { TemplateListingStatus } from 'src/modules/marketplace/domain/enums/template-listing-status.enum';
import { TemplateOfferType } from 'src/modules/marketplace/domain/enums/template-offer-type.enum';
import { TemplatePrice } from 'src/modules/marketplace/domain/value-objects/template-price.vo';
import { TemplateStatus } from 'src/modules/template/domain/enums/template-status.enum';
import { TemplateVisibility } from 'src/modules/template/domain/enums/template-visibility.enum';
import { CreateTemplatePurchaseCheckoutCommand } from './create-template-purchase-checkout/create-template-purchase-checkout.command';
import { CreateTemplatePurchaseCheckoutHandler } from './create-template-purchase-checkout/create-template-purchase-checkout.handler';
import { CreateTemplatePurchaseCommand } from './create-template-purchase/create-template-purchase.command';
import { CreateTemplatePurchaseHandler } from './create-template-purchase/create-template-purchase.handler';
import { ProcessMarketplaceStripeWebhookCommand } from './process-stripe-webhook/process-marketplace-stripe-webhook.command';
import { ProcessMarketplaceStripeWebhookHandler } from './process-stripe-webhook/process-marketplace-stripe-webhook.handler';

const TEMPLATE = 'template-1';
const BUYER = 'buyer-1';
const CREATOR = 'creator-1';
const VERSION = 'version-1';
const MINUTE = 60_000;
const context = { transaction: true };
const { PENDING, PAID, EXPIRED, RECONCILIATION_REQUIRED } =
  TemplatePurchaseStatus;

function createPurchase() {
  return TemplatePurchase.create({
    templateId: TEMPLATE,
    listingId: 'listing-1',
    buyerId: BUYER,
    publishedVersionId: VERSION,
    amount: 100_000,
    currency: 'VND',
    commissionRateBps: 500,
    idempotencyKey: 'key-1',
    expiresAt: new Date(Date.now() + 60 * MINUTE),
  });
}

function createListing(
  overrides: Partial<
    Parameters<typeof TemplateListingAggregate.restore>[0]
  > = {},
) {
  return TemplateListingAggregate.restore({
    id: 'listing-1',
    templateId: TEMPLATE,
    offerType: TemplateOfferType.PAID,
    status: TemplateListingStatus.PUBLISHED,
    price: TemplatePrice.create({ amount: 100_000, currency: 'VND' }),
    createdBy: CREATOR,
    publishedVersionId: VERSION,
    publishedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

function createVersion(
  overrides: { draft?: boolean; templateId?: string } = {},
) {
  return {
    getId: () => VERSION,
    getTemplateId: () => overrides.templateId ?? TEMPLATE,
    isDraft: () => overrides.draft ?? false,
  };
}

function setup(stored: TemplatePurchase | null = null) {
  const state = {
    stored,
    visibility: TemplateVisibility.PUBLIC,
    status: TemplateStatus.PUBLISHED,
    listing: createListing() as TemplateListingAggregate | null,
    version: createVersion() as ReturnType<typeof createVersion> | null,
    entitlement: null as TemplateEntitlement | null,
    awaitingReconciliation: false,
  };
  const template = {
    getId: () => TEMPLATE,
    getCreatedBy: () => CREATOR,
    getVisibility: () => state.visibility,
    getStatus: () => state.status,
  };
  const templates = {
    findById: jest
      .fn<Promise<typeof template | null>, []>()
      .mockResolvedValue(template),
    findByIdForUpdate: jest
      .fn<Promise<typeof template | null>, []>()
      .mockResolvedValue(template),
  };
  const versions = {
    findById: jest.fn(() => Promise.resolve(state.version)),
    findPublishedByTemplateId: jest.fn(() => Promise.resolve(state.version)),
  };
  const listings = {
    findByTemplateId: jest.fn(() => Promise.resolve(state.listing)),
  };
  const purchases = {
    findByBuyerAndIdempotencyKey: jest.fn((buyerId: string, key: string) =>
      Promise.resolve(
        state.stored?.getBuyerId() === buyerId &&
          state.stored.getIdempotencyKey() === key
          ? state.stored
          : null,
      ),
    ),
    findByIdForUpdate: jest.fn((id: string) =>
      Promise.resolve(state.stored?.getId() === id ? state.stored : null),
    ),
    findById: jest.fn((id: string) =>
      Promise.resolve(state.stored?.getId() === id ? state.stored : null),
    ),
    findByOrderCodeForUpdate: jest.fn((code: string) =>
      Promise.resolve(
        state.stored?.getOrderCode() === code ? state.stored : null,
      ),
    ),
    existsByBuyerTemplateAndStatus: jest.fn(() =>
      Promise.resolve(state.awaitingReconciliation),
    ),
    create: jest.fn((value: TemplatePurchase) => {
      state.stored = value;
      return Promise.resolve(value);
    }),
    save: jest.fn((value: TemplatePurchase) => Promise.resolve(value)),
  };
  const entitlements = {
    findByTemplateAndUser: jest.fn(() => Promise.resolve(state.entitlement)),
    create: jest.fn((value: TemplateEntitlement) => {
      state.entitlement = value;
      return Promise.resolve(value);
    }),
    upgradeFreeClaimToPaidPurchase: jest.fn().mockResolvedValue(true),
  };
  const seenEvents = new Set<string>();
  const events = {
    insertIfAbsent: jest.fn((event: MarketplaceWebhookEvent) => {
      const key = `${event.getProvider()}:${event.getProviderEventId()}`;
      const inserted = !seenEvents.has(key);
      seenEvents.add(key);
      return Promise.resolve(inserted);
    }),
    save: jest.fn((event: MarketplaceWebhookEvent) => Promise.resolve(event)),
  };
  const rates = { getCurrentRateBps: jest.fn().mockResolvedValue(500) };
  let inTransaction = false;
  const uow = {
    runInTransaction: jest.fn(
      async (work: (value: unknown) => Promise<unknown>) => {
        inTransaction = true;
        try {
          return await work(context);
        } finally {
          inTransaction = false;
        }
      },
    ),
  };
  const stripe = {
    createMarketplaceCheckout: jest.fn(() => {
      expect(inTransaction).toBe(false);
      return Promise.resolve({
        checkoutUrl: 'https://example.test/checkout',
        checkoutMethod: 'GET',
        checkoutFields: {},
      });
    }),
  };
  const eligibility = new TemplatePurchaseEligibilityService(
    entitlements as never,
    purchases as never,
  );

  const create = (key = 'key-1', buyerId = BUYER, templateId = TEMPLATE) =>
    new CreateTemplatePurchaseHandler(
      templates as never,
      versions as never,
      listings as never,
      eligibility,
      purchases as never,
      rates as never,
      uow as never,
      realtime as never,
    ).execute(new CreateTemplatePurchaseCommand(templateId, buyerId, key));
  const checkout = (
    purchaseId: string,
    buyerId = BUYER,
    provider = TemplatePurchaseProvider.STRIPE,
  ) =>
    new CreateTemplatePurchaseCheckoutHandler(
      purchases as never,
      stripe as never,
      uow as never,
      templates as never,
      eligibility,
    ).execute(
      new CreateTemplatePurchaseCheckoutCommand(purchaseId, buyerId, provider),
    );
  const webhook = (event: unknown) =>
    new ProcessMarketplaceStripeWebhookHandler(
      new TemplatePurchaseSettlementService(
        purchases as never,
        entitlements as never,
        templates as never,
      ),
      purchases as never,
      events as never,
      uow as never,
      realtime as never,
    ).execute(new ProcessMarketplaceStripeWebhookCommand(event as never));

  return {
    state,
    templates,
    versions,
    purchases,
    entitlements,
    events,
    rates,
    uow,
    stripe,
    create,
    checkout,
    webhook,
  };
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const realtime = { publish: jest.fn(), evict: jest.fn() };

describe('CreateTemplatePurchaseHandler', () => {
  it('stores the current price, version and commission for one hour', async () => {
    const s = setup();
    const startedAt = Date.now();

    const purchase = await s.create();

    expect(purchase).toMatchObject({
      templateId: TEMPLATE,
      listingId: 'listing-1',
      buyerId: BUYER,
      publishedVersionId: VERSION,
      amount: 100_000,
      currency: 'VND',
      commissionRateBps: 500,
      platformFeeAmount: 5_000,
      status: PENDING,
    });
    const lifetime = purchase.getExpiresAt().getTime() - startedAt;
    expect(Math.abs(lifetime - 60 * MINUTE)).toBeLessThan(5_000);
    expect(s.rates.getCurrentRateBps).toHaveBeenCalledWith(context);
    expect(s.purchases.create).toHaveBeenCalledWith(purchase, context);
    expect(s.templates.findByIdForUpdate).toHaveBeenCalledWith(
      TEMPLATE,
      context,
    );
    expect(realtime.publish).toHaveBeenCalledWith(`user:${BUYER}`, {
      type: 'template.purchased',
      payload: { templateId: TEMPLATE },
    });
  });

  it('uses the latest published version when the listing has none', async () => {
    const s = setup();
    s.state.listing = createListing({ publishedVersionId: null });

    await s.create();

    expect(s.versions.findById).not.toHaveBeenCalled();
    expect(s.versions.findPublishedByTemplateId).toHaveBeenCalledWith(
      TEMPLATE,
      context,
    );
  });

  it('returns the first purchase when the request is repeated', async () => {
    const s = setup();

    const first = await s.create();
    await expect(s.create()).resolves.toBe(first);

    expect(s.purchases.create).toHaveBeenCalledTimes(1);
    await expect(s.create('key-1', BUYER, 'template-2')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('returns the purchase saved by a simultaneous request', async () => {
    const s = setup();
    const winner = createPurchase();
    s.purchases.create.mockImplementation(() => {
      s.state.stored = winner;
      return Promise.reject(
        Object.assign(new Error('duplicate'), {
          driverError: {
            code: '23505',
            constraint: 'UQ_template_purchases_buyer_id_idempotency_key',
          },
        }),
      );
    });

    await expect(s.create()).resolves.toBe(winner);
  });

  it('does not hide another database error', async () => {
    const s = setup();
    const error = Object.assign(new Error('duplicate'), {
      driverError: { code: '23505', constraint: 'UQ_other' },
    });
    s.purchases.create.mockRejectedValue(error);

    await expect(s.create()).rejects.toBe(error);
  });

  type Setup = ReturnType<typeof setup>;
  it.each([
    {
      name: 'a missing template',
      error: NotFoundException,
      change: (s: Setup) =>
        s.templates.findByIdForUpdate.mockResolvedValue(null),
    },
    {
      name: 'a private template',
      error: NotFoundException,
      change: (s: Setup) => {
        s.state.visibility = TemplateVisibility.PRIVATE;
      },
    },
    {
      name: 'an archived template',
      error: NotFoundException,
      change: (s: Setup) => {
        s.state.status = TemplateStatus.ARCHIVED;
      },
    },
    {
      name: 'a missing listing',
      error: NotFoundException,
      change: (s: Setup) => {
        s.state.listing = null;
      },
    },
    {
      name: 'a draft listing',
      error: NotFoundException,
      change: (s: Setup) => {
        s.state.listing = createListing({
          status: TemplateListingStatus.DRAFT,
        });
      },
    },
    {
      name: 'a free listing',
      error: BadRequestException,
      change: (s: Setup) => {
        s.state.listing = createListing({
          offerType: TemplateOfferType.FREE,
          price: TemplatePrice.free(),
        });
      },
    },
    {
      name: 'a missing version',
      error: NotFoundException,
      change: (s: Setup) => {
        s.state.version = null;
      },
    },
    {
      name: 'a draft version',
      error: NotFoundException,
      change: (s: Setup) => {
        s.state.version = createVersion({ draft: true });
      },
    },
    {
      name: 'a version of another template',
      error: NotFoundException,
      change: (s: Setup) => {
        s.state.version = createVersion({ templateId: 'template-2' });
      },
    },
    {
      name: 'a template already bought',
      error: ConflictException,
      change: (s: Setup) => {
        s.state.entitlement = TemplateEntitlement.create({
          templateId: TEMPLATE,
          userId: BUYER,
          source: TemplateEntitlementSource.PAID_PURCHASE,
        });
      },
    },
    {
      name: 'an unresolved earlier payment',
      error: ConflictException,
      change: (s: Setup) => {
        s.state.awaitingReconciliation = true;
      },
    },
  ])('does not create a purchase for $name', async ({ error, change }) => {
    const s = setup();
    change(s);

    await expect(s.create()).rejects.toBeInstanceOf(error);
    expect(s.purchases.create).not.toHaveBeenCalled();
  });

  it('does not let creators buy their own template', async () => {
    const s = setup();

    await expect(s.create('key-1', CREATOR)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(s.purchases.create).not.toHaveBeenCalled();
  });
});

describe('CreateTemplatePurchaseCheckoutHandler', () => {
  it('saves the provider, then calls Stripe outside the transaction', async () => {
    const purchase = createPurchase();
    const s = setup(purchase);

    await expect(s.checkout(purchase.getId())).resolves.toMatchObject({
      checkoutUrl: 'https://example.test/checkout',
    });

    expect(purchase.getProvider()).toBe(TemplatePurchaseProvider.STRIPE);
    expect(s.purchases.save).toHaveBeenCalledWith(purchase, context);
    expect(s.stripe.createMarketplaceCheckout).toHaveBeenCalledWith({
      purchaseId: purchase.getId(),
      templateId: TEMPLATE,
      orderCode: purchase.getOrderCode(),
      amount: 100_000,
      currency: 'VND',
      expiresAt: purchase.getExpiresAt(),
    });
  });

  it('can be repeated without saving the provider again', async () => {
    const purchase = createPurchase();
    const s = setup(purchase);

    await s.checkout(purchase.getId());
    await s.checkout(purchase.getId());

    expect(s.purchases.save).toHaveBeenCalledTimes(1);
    expect(s.stripe.createMarketplaceCheckout).toHaveBeenCalledTimes(2);
  });

  it.each([
    [32 * MINUTE, true],
    [30 * MINUTE, false],
  ])('with %i ms remaining allows checkout: %s', async (remaining, allowed) => {
    const purchase = createPurchase();
    const s = setup(purchase);
    jest.useFakeTimers({
      now: purchase.getExpiresAt().getTime() - remaining,
      doNotFake: ['nextTick', 'setImmediate'],
    });

    const result = s.checkout(purchase.getId());

    if (allowed) await expect(result).resolves.toBeDefined();
    else await expect(result).rejects.toBeInstanceOf(ConflictException);
    expect(s.stripe.createMarketplaceCheckout).toHaveBeenCalledTimes(
      allowed ? 1 : 0,
    );
  });

  it('refuses a missing purchase, another buyer and a finished purchase', async () => {
    const purchase = createPurchase();
    const s = setup(purchase);

    await expect(s.checkout('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      s.checkout(purchase.getId(), 'other-buyer'),
    ).rejects.toBeInstanceOf(NotFoundException);
    purchase.fail();
    await expect(s.checkout(purchase.getId())).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(s.purchases.save).not.toHaveBeenCalled();
    expect(s.stripe.createMarketplaceCheckout).not.toHaveBeenCalled();
  });

  it('checks the provider, template and ownership again before payment', async () => {
    const purchase = createPurchase();
    const s = setup(purchase);

    await expect(
      s.checkout(purchase.getId(), BUYER, 'OTHER' as TemplatePurchaseProvider),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(s.uow.runInTransaction).not.toHaveBeenCalled();

    s.state.entitlement = TemplateEntitlement.create({
      templateId: TEMPLATE,
      userId: BUYER,
      source: TemplateEntitlementSource.PAID_PURCHASE,
    });
    await expect(s.checkout(purchase.getId())).rejects.toBeInstanceOf(
      ConflictException,
    );

    s.templates.findById.mockResolvedValue(null);
    await expect(s.checkout(purchase.getId())).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(s.stripe.createMarketplaceCheckout).not.toHaveBeenCalled();
  });
});

describe('ProcessMarketplaceStripeWebhookHandler', () => {
  function event(
    purchase: TemplatePurchase,
    session: Record<string, unknown> = {},
    overrides: Record<string, unknown> = {},
  ) {
    return {
      id: 'evt_1',
      type: 'checkout.session.completed',
      livemode: false,
      created: Math.floor(Date.now() / 1000),
      ...overrides,
      data: {
        object: {
          id: 'cs_test_1',
          livemode: false,
          mode: 'payment',
          status: 'complete',
          payment_status: 'paid',
          payment_method_types: ['card'],
          payment_intent: 'pi_1',
          client_reference_id: purchase.getId(),
          currency: 'vnd',
          amount_total: 100_000,
          metadata: {
            purpose: 'MARKETPLACE_TEMPLATE_PURCHASE',
            purchaseId: purchase.getId(),
            templateId: TEMPLATE,
            orderCode: purchase.getOrderCode(),
          },
          ...session,
        },
      },
    };
  }

  function setupWebhook() {
    const purchase = createPurchase();
    purchase.selectProvider(TemplatePurchaseProvider.STRIPE);
    return { purchase, s: setup(purchase) };
  }

  function expectEvent(
    s: ReturnType<typeof setup>,
    status: MarketplaceWebhookStatus,
  ) {
    expect(s.events.save).toHaveBeenCalledTimes(1);
    expect(s.events.save).toHaveBeenCalledWith(
      expect.objectContaining({ status }),
      context,
    );
  }

  it('grants the template once when Stripe repeats the event', async () => {
    const { purchase, s } = setupWebhook();
    const completed = event(purchase);
    realtime.publish.mockClear();

    await s.webhook(completed);
    await s.webhook(completed);

    expect(realtime.publish).toHaveBeenCalledTimes(1);
    expect(realtime.publish).toHaveBeenCalledWith(`user:${BUYER}`, {
      type: 'template.purchased',
      payload: { templateId: TEMPLATE },
    });

    expect(purchase.getStatus()).toBe(PAID);
    expect(purchase.getPaidAt()).toEqual(new Date(completed.created * 1000));
    expect(purchase.getEntitlementId()).toBe(s.state.entitlement!.getId());
    expect(s.state.entitlement).toMatchObject({
      templateId: TEMPLATE,
      userId: BUYER,
      source: TemplateEntitlementSource.PAID_PURCHASE,
    });
    expect(s.entitlements.create).toHaveBeenCalledTimes(1);
    expect(s.purchases.save).toHaveBeenCalledTimes(1);
    expectEvent(s, MarketplaceWebhookStatus.PROCESSED);
  });

  it('ignores a second completed event for a paid purchase', async () => {
    const { purchase, s } = setupWebhook();
    await s.webhook(event(purchase));
    s.events.save.mockClear();

    await s.webhook(event(purchase, {}, { id: 'evt_2' }));

    expect(s.entitlements.create).toHaveBeenCalledTimes(1);
    expect(purchase.getStatus()).toBe(PAID);
    expectEvent(s, MarketplaceWebhookStatus.IGNORED);
  });

  it.each([
    ['payment is not confirmed', { payment_status: 'unpaid' }],
    ['the session is still open', { status: 'open' }],
    ['the session is live', { livemode: true }],
    ['the mode is a subscription', { mode: 'subscription' }],
    ['the method is not a card', { payment_method_types: ['link'] }],
    ['there is no payment intent', { payment_intent: null }],
    ['the currency differs', { currency: 'usd' }],
    ['the amount is zero', { amount_total: 0 }],
    ['the amount is not a whole number', { amount_total: 1.5 }],
    ['the reference differs', { client_reference_id: 'other' }],
  ])('needs manual review when %s', async (_name, session) => {
    const { purchase, s } = setupWebhook();

    await s.webhook(event(purchase, session));

    expect(purchase.getStatus()).toBe(PENDING);
    expect(s.purchases.save).not.toHaveBeenCalled();
    expect(s.entitlements.create).not.toHaveBeenCalled();
    expectEvent(s, MarketplaceWebhookStatus.RECONCILIATION_REQUIRED);
  });

  it('needs manual review when the paid amount differs', async () => {
    const { purchase, s } = setupWebhook();

    await s.webhook(event(purchase, { amount_total: 99_999 }));

    expect(purchase.getStatus()).toBe(RECONCILIATION_REQUIRED);
    expect(s.purchases.save).toHaveBeenCalledWith(purchase, context);
    expect(s.entitlements.create).not.toHaveBeenCalled();
    expectEvent(s, MarketplaceWebhookStatus.RECONCILIATION_REQUIRED);
  });

  it('needs manual review when payment happened after the purchase expired', async () => {
    const { purchase, s } = setupWebhook();
    const created = Math.ceil(purchase.getExpiresAt().getTime() / 1000);

    await s.webhook(event(purchase, {}, { created }));

    expect(purchase.getStatus()).toBe(RECONCILIATION_REQUIRED);
    expect(s.entitlements.create).not.toHaveBeenCalled();
  });

  it('needs manual review when the purchase or template is missing', async () => {
    const missingPurchase = setupWebhook();
    missingPurchase.s.state.stored = null;
    await missingPurchase.s.webhook(event(missingPurchase.purchase));
    expect(missingPurchase.s.purchases.save).not.toHaveBeenCalled();
    expectEvent(
      missingPurchase.s,
      MarketplaceWebhookStatus.RECONCILIATION_REQUIRED,
    );

    const missingTemplate = setupWebhook();
    missingTemplate.s.templates.findByIdForUpdate.mockResolvedValue(null);
    await missingTemplate.s.webhook(event(missingTemplate.purchase));
    expect(missingTemplate.purchase.getStatus()).toBe(RECONCILIATION_REQUIRED);
    expect(missingTemplate.s.entitlements.create).not.toHaveBeenCalled();
  });

  it('needs manual review when the metadata names another template', async () => {
    const { purchase, s } = setupWebhook();
    const completed = event(purchase);
    completed.data.object.metadata.templateId = 'template-2';

    await s.webhook(completed);

    expect(purchase.getStatus()).toBe(RECONCILIATION_REQUIRED);
    expect(s.entitlements.create).not.toHaveBeenCalled();
  });

  it('keeps a purchase in manual review when another event arrives', async () => {
    const { purchase, s } = setupWebhook();
    purchase.requireReconciliation();

    await s.webhook(event(purchase));

    expect(purchase.getStatus()).toBe(RECONCILIATION_REQUIRED);
    expect(s.purchases.save).not.toHaveBeenCalled();
    expectEvent(s, MarketplaceWebhookStatus.RECONCILIATION_REQUIRED);
  });

  it('needs manual review when a free claim changes during the upgrade', async () => {
    const { purchase, s } = setupWebhook();
    s.state.entitlement = TemplateEntitlement.create({
      templateId: TEMPLATE,
      userId: BUYER,
      source: TemplateEntitlementSource.FREE_CLAIM,
    });
    s.entitlements.upgradeFreeClaimToPaidPurchase.mockResolvedValue(false);

    await s.webhook(event(purchase));

    expect(purchase.getStatus()).toBe(RECONCILIATION_REQUIRED);
    expect(s.entitlements.create).not.toHaveBeenCalled();
  });

  it('lets Stripe retry when saving fails', async () => {
    const { purchase, s } = setupWebhook();
    const error = new Error('database down');
    s.entitlements.create.mockRejectedValue(error);

    await expect(s.webhook(event(purchase))).rejects.toBe(error);

    expect(purchase.getStatus()).toBe(PENDING);
    expect(s.events.save).not.toHaveBeenCalled();
  });

  it('rejects live events and skips other payments without recording them', async () => {
    const { purchase, s } = setupWebhook();

    await expect(
      s.webhook(event(purchase, {}, { livemode: true })),
    ).rejects.toBeInstanceOf(BadRequestException);
    await s.webhook(event(purchase, { metadata: { purpose: 'BILLING' } }));

    expect(s.uow.runInTransaction).not.toHaveBeenCalled();
    expect(s.events.insertIfAbsent).not.toHaveBeenCalled();
  });

  it('records an unrelated event without changing the purchase', async () => {
    const { purchase, s } = setupWebhook();

    await s.webhook(
      event(purchase, {}, { type: 'checkout.session.async_payment_failed' }),
    );

    expect(purchase.getStatus()).toBe(PENDING);
    expect(s.purchases.findByOrderCodeForUpdate).not.toHaveBeenCalled();
    expectEvent(s, MarketplaceWebhookStatus.IGNORED);
  });

  describe('expired session', () => {
    const expired = (
      purchase: TemplatePurchase,
      session: Record<string, unknown> = {},
    ) =>
      event(
        purchase,
        { status: 'expired', payment_status: 'unpaid', ...session },
        { type: 'checkout.session.expired' },
      );

    function passExpiry(purchase: TemplatePurchase) {
      jest.useFakeTimers({
        now: purchase.getExpiresAt().getTime(),
        doNotFake: ['nextTick', 'setImmediate'],
      });
    }

    it('expires a pending purchase once its time has passed', async () => {
      const { purchase, s } = setupWebhook();
      passExpiry(purchase);

      await s.webhook(expired(purchase));

      expect(purchase.getStatus()).toBe(EXPIRED);
      expect(s.purchases.save).toHaveBeenCalledWith(purchase, context);
      expectEvent(s, MarketplaceWebhookStatus.PROCESSED);
    });

    it('keeps a purchase that still has time', async () => {
      const { purchase, s } = setupWebhook();

      await s.webhook(expired(purchase));

      expect(purchase.getStatus()).toBe(PENDING);
      expect(s.purchases.save).not.toHaveBeenCalled();
      expectEvent(s, MarketplaceWebhookStatus.IGNORED);
    });

    it('never expires a paid purchase', async () => {
      const { purchase, s } = setupWebhook();
      purchase.markPaid('entitlement-1', new Date());
      passExpiry(purchase);

      await s.webhook(expired(purchase));

      expect(purchase.getStatus()).toBe(PAID);
      expect(s.purchases.save).not.toHaveBeenCalled();
      expectEvent(s, MarketplaceWebhookStatus.IGNORED);
    });

    it.each([
      ['paid', { payment_status: 'paid' }],
      ['linked to another purchase', { client_reference_id: 'other' }],
    ])('ignores a session that is %s', async (_name, session) => {
      const { purchase, s } = setupWebhook();
      passExpiry(purchase);

      await s.webhook(expired(purchase, session));

      expect(purchase.getStatus()).toBe(PENDING);
      expectEvent(s, MarketplaceWebhookStatus.IGNORED);
    });

    it('ignores an order code that belongs to another purchase', async () => {
      const { purchase, s } = setupWebhook();
      passExpiry(purchase);
      const changed = expired(purchase, { client_reference_id: 'other' });
      changed.data.object.metadata.purchaseId = 'other';

      await s.webhook(changed);

      expect(purchase.getStatus()).toBe(PENDING);
      expectEvent(s, MarketplaceWebhookStatus.IGNORED);
    });
  });
});

describe('MarketplaceWebhookEvent', () => {
  const params = {
    provider: ' stripe ',
    providerEventId: ' evt_1 ',
    eventType: ' checkout.session.completed ',
    payload: {},
  };

  it('normalizes identifiers so repeated events can be matched', () => {
    const event = MarketplaceWebhookEvent.create(params);

    expect(event.getProvider()).toBe('STRIPE');
    expect(event.getProviderEventId()).toBe('evt_1');
    expect(event.getEventType()).toBe('checkout.session.completed');
    expect(event.getStatus()).toBe(MarketplaceWebhookStatus.PENDING);
    expect(event.getProcessedAt()).toBeNull();
  });

  it.each(['provider', 'providerEventId', 'eventType'])(
    'rejects an empty %s',
    (field) => {
      expect(() =>
        MarketplaceWebhookEvent.create({ ...params, [field]: '  ' }),
      ).toThrow('is required');
    },
  );
});
