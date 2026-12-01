import { BillingProvider } from '../constants/billing-provider.constant';
import { PaymentOrderStatus } from '../constants/payment-order-status.constant';
import { PaymentOrder } from './payment-order.entity';

const params = {
  workspaceId: 'workspace-1',
  planPriceId: 'price-1',
  provider: BillingProvider.STRIPE,
  orderCode: ' tm123 ',
  amount: 99000,
  currency: ' vnd ',
  createdBy: 'user-1',
};

describe('PaymentOrder', () => {
  it('starts pending with normalized values and no credit', () => {
    const order = PaymentOrder.create(params);

    expect(order.getStatus()).toBe(PaymentOrderStatus.PENDING);
    expect(order.getOrderCode()).toBe('TM123');
    expect(order.getCurrency()).toBe('VND');
    expect(order.getCreditAmount()).toBe(0);
    expect(order.getPaidAt()).toBeNull();
  });

  it.each([
    [{ amount: 0 }, 'amount must be a positive safe integer'],
    [{ amount: 1.5 }, 'amount must be a positive safe integer'],
    [{ creditAmount: -1 }, 'credit amount must be a non-negative'],
    [{ currency: 'VN' }, 'currency must contain 3 letters'],
    [{ orderCode: 'TM-1' }, 'only letters and numbers'],
    [{ orderCode: 'A'.repeat(101) }, 'must not exceed 100 characters'],
  ])('rejects %j', (overrides, message) => {
    expect(() => PaymentOrder.create({ ...params, ...overrides })).toThrow(
      message,
    );
  });

  const changes = [
    ['markPaid', PaymentOrderStatus.PAID],
    ['markFailed', PaymentOrderStatus.FAILED],
    ['markExpired', PaymentOrderStatus.EXPIRED],
    ['cancel', PaymentOrderStatus.CANCELED],
  ] as const;

  describe.each(changes)('%s', (change, status) => {
    it('can be repeated but then blocks every other result', () => {
      const order = PaymentOrder.create(params);
      order[change]();
      const paidAt = order.getPaidAt();
      order[change](new Date(0));

      expect(order.getStatus()).toBe(status);
      expect(order.getPaidAt()).toBe(paidAt);
      for (const [other] of changes.filter(([name]) => name !== change)) {
        expect(() => order[other]()).toThrow(`with status ${status}`);
      }
      expect(order.getStatus()).toBe(status);
    });
  });

  it('is expired exactly at its deadline', () => {
    const expiresAt = new Date('2026-12-01T00:00:00Z');
    const createdAt = new Date('2026-11-30T00:00:00Z');
    const order = PaymentOrder.create({ ...params, createdAt, expiresAt });

    expect(order.isExpiredAt(new Date(expiresAt.getTime() - 1))).toBe(false);
    expect(order.isExpiredAt(expiresAt)).toBe(true);
    expect(PaymentOrder.create(params).isExpiredAt(expiresAt)).toBe(false);
    expect(() =>
      PaymentOrder.create({ ...params, createdAt: expiresAt, expiresAt }),
    ).toThrow();
  });

  it('needs a subscription id and refuses stored paid orders without a date', () => {
    const order = PaymentOrder.create(params);
    expect(() => order.attachSubscription(' ')).toThrow(
      'Subscription ID is required',
    );
    order.attachSubscription('subscription-1');
    expect(order.getSubscriptionId()).toBe('subscription-1');

    expect(() =>
      PaymentOrder.reconstitute({
        ...params,
        id: 'order-1',
        subscriptionId: null,
        creditAmount: 0,
        status: PaymentOrderStatus.PAID,
        expiresAt: null,
        paidAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ).toThrow('Paid payment order must have paidAt');
  });
});
