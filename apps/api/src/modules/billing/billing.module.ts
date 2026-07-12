import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { BillingStripeService } from './billing-stripe.service';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PlanLimitGuard } from './plan-limit.guard';
import { ReadOnlyGuard } from './read-only.guard';
import { WebhookController } from './webhook.controller';

/**
 * Domínio billing (E08, RN-I). Limites e ciclo de vida server-side (S08.2) +
 * Stripe Checkout/Portal/webhooks (S08.1). Registra o `ReadOnlyGuard` como guard
 * GLOBAL (APP_GUARD) para o modo leitura valer em toda mutação; exporta
 * `BillingService` e `PlanLimitGuard` para o job de ciclo de vida e para os
 * módulos que aplicam limites (templates, users). AuthModule dá TokensService.
 */
@Module({
  imports: [AuthModule],
  controllers: [BillingController, WebhookController],
  providers: [
    BillingService,
    BillingStripeService,
    PlanLimitGuard,
    ReadOnlyGuard,
    { provide: APP_GUARD, useClass: ReadOnlyGuard },
  ],
  exports: [BillingService, PlanLimitGuard],
})
export class BillingModule {}
