import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { StripeCheckoutService } from './infrastructure/providers/stripe/stripe-checkout.service';
import { StripeWebhookService } from './infrastructure/providers/stripe/stripe-webhook.service';
import { PAYMENT_TYPES } from './payment.types';

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: PAYMENT_TYPES.providers.StripeCheckoutService,
      useClass: StripeCheckoutService,
    },
    {
      provide: PAYMENT_TYPES.providers.StripeWebhookService,
      useClass: StripeWebhookService,
    },
  ],
  exports: [
    PAYMENT_TYPES.providers.StripeCheckoutService,
    PAYMENT_TYPES.providers.StripeWebhookService,
  ],
})
export class PaymentModule {}
