import {
  TemplatePurchase,
  TemplatePurchaseProvider,
  TemplatePurchaseStatus,
} from './template-purchase.aggregate';

const create = (amount: number, commissionRateBps: number) =>
  TemplatePurchase.create({
    templateId: 'template-1',
    listingId: 'listing-1',
    buyerId: 'buyer-1',
    publishedVersionId: 'version-1',
    amount,
    currency: 'VND',
    commissionRateBps,
    idempotencyKey: 'key-1',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

describe('TemplatePurchase commission', () => {
  it.each([
    [100000, 500, 5000],
    [99999, 500, 4999],
    [100000, 0, 0],
    [100000, 10000, 100000],
    [Number.MAX_SAFE_INTEGER, 1, 900719925474],
  ])('amount %i at %i bps keeps fee %i', (amount, rate, fee) => {
    const purchase = create(amount, rate);

    expect(purchase.getCommissionRateBps()).toBe(rate);
    expect(purchase.getPlatformFeeAmount()).toBe(fee);
  });

  it.each([-1, 10001, 2.5, Number.NaN])('rejects rate %p', (rate) => {
    expect(() => create(100000, rate)).toThrow('Invalid commission rate');
  });
});

describe('TemplatePurchase lifecycle', () => {
  const valid = {
    templateId: 'template-1',
    listingId: 'listing-1',
    buyerId: 'buyer-1',
    publishedVersionId: 'version-1',
    amount: 100000,
    currency: 'VND',
    commissionRateBps: 500,
    idempotencyKey: 'key-1',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  };
  const { STRIPE } = TemplatePurchaseProvider;
  const withProvider = () => {
    const purchase = create(100000, 500);
    purchase.selectProvider(STRIPE);
    return purchase;
  };
  const restoreExpired = () =>
    TemplatePurchase.restore({
      ...valid,
      id: 'purchase-1',
      orderCode: `TP${'A'.repeat(32)}`,
      platformFeeAmount: 5000,
      status: TemplatePurchaseStatus.PENDING,
      provider: STRIPE,
      entitlementId: null,
      paidAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() - 1000),
    });

  it.each([
    [{ buyerId: ' ' }, 'Purchase identifiers are required'],
    [{ idempotencyKey: '' }, 'Purchase identifiers are required'],
    [{ amount: 0 }, 'Purchase amount must be positive'],
    [{ amount: 1.5 }, 'Purchase amount must be positive'],
    [{ currency: 'USD' }, 'Only VND is supported'],
    [{ expiresAt: new Date(0) }, 'Invalid purchase expiration'],
    [{ expiresAt: new Date(Number.NaN) }, 'Invalid purchase expiration'],
  ])('rejects %j', (overrides, message) => {
    expect(() => TemplatePurchase.create({ ...valid, ...overrides })).toThrow(
      message,
    );
  });

  it('is paid once for one entitlement', () => {
    const purchase = withProvider();
    const paidAt = new Date();

    purchase.markPaid('entitlement-1', paidAt);
    purchase.markPaid('entitlement-1', new Date(paidAt.getTime() + 1000));

    expect(purchase.getPaidAt()).toEqual(paidAt);
    expect(() => purchase.markPaid('entitlement-2', paidAt)).toThrow(
      'Purchase already settled',
    );
    expect(purchase.getEntitlementId()).toBe('entitlement-1');
    expect(() => purchase.requireReconciliation()).toThrow(
      'Paid purchase cannot be reconciled again',
    );
    expect(purchase.getStatus()).toBe(TemplatePurchaseStatus.PAID);
  });

  it('cannot be paid with missing or invalid payment details', () => {
    expect(() =>
      create(100000, 500).markPaid('entitlement-1', new Date()),
    ).toThrow('Payment provider is required');

    const purchase = withProvider();
    expect(() => purchase.markPaid(' ', new Date())).toThrow(
      'Entitlement id is required',
    );
    expect(() =>
      purchase.markPaid('entitlement-1', new Date(Number.NaN)),
    ).toThrow('Invalid payment timestamp');
    expect(() =>
      purchase.markPaid('entitlement-1', purchase.getExpiresAt()),
    ).toThrow('Expired purchase requires reconciliation');
    expect(purchase.getStatus()).toBe(TemplatePurchaseStatus.PENDING);
  });

  it('expires only after its deadline and then accepts no payment', () => {
    expect(() => withProvider().expire()).toThrow('Purchase has not expired');

    const purchase = restoreExpired();
    expect(() => purchase.selectProvider(STRIPE)).toThrow(
      'Purchase has expired',
    );
    purchase.expire();
    purchase.expire();

    expect(purchase.getStatus()).toBe(TemplatePurchaseStatus.EXPIRED);
    expect(() => purchase.markPaid('entitlement-1', new Date(0))).toThrow(
      'Purchase requires reconciliation',
    );
    expect(() => purchase.fail()).toThrow('Only pending purchases can fail');
    expect(() => purchase.selectProvider(STRIPE)).toThrow(
      'Purchase is not pending',
    );
  });

  it('resolves manual review only once', () => {
    const granted = withProvider();
    const resolvedAt = new Date();
    expect(() =>
      granted.resolveReconciliationAsPaid('entitlement-1', resolvedAt),
    ).toThrow('Purchase is not awaiting reconciliation');

    granted.requireReconciliation();
    granted.requireReconciliation();
    expect(() => granted.resolveReconciliationAsPaid(' ', resolvedAt)).toThrow(
      'Entitlement id is required',
    );
    granted.resolveReconciliationAsPaid('entitlement-1', resolvedAt);
    expect(granted.getStatus()).toBe(TemplatePurchaseStatus.PAID);
    expect(granted.getPaidAt()).toEqual(resolvedAt);
    expect(() => granted.resolveReconciliationAsRefunded()).toThrow(
      'Purchase is not awaiting reconciliation',
    );

    const refunded = withProvider();
    refunded.requireReconciliation();
    refunded.resolveReconciliationAsRefunded();
    expect(refunded.getStatus()).toBe(TemplatePurchaseStatus.REFUNDED);
    expect(refunded.getEntitlementId()).toBeNull();
  });
});
