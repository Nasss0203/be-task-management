export const PAYMENT_TYPES = {
  providers: {
    StripeCheckoutService: Symbol('StripeCheckoutService'),
    StripeWebhookService: Symbol('StripeWebhookService'),
  },
} as const;
