import { BadRequestException, Controller, Headers, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { BillingStripeService } from './billing-stripe.service';

/**
 * Webhook do Stripe (S08.1, RN-I06). Público (sem JWT): a autenticidade vem da
 * assinatura sobre o corpo CRU (`req.rawBody`, habilitado no bootstrap).
 * Idempotente por `event.id`. Fica na allowlist do ReadOnlyGuard.
 */
@Controller('webhooks')
export class WebhookController {
  constructor(private readonly stripe: BillingStripeService) {}

  @Post('stripe')
  async stripe_(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    const raw = req.rawBody;
    if (!raw) {
      throw new BadRequestException({ type: 'missing_body', title: 'Corpo do webhook ausente' });
    }
    let event;
    try {
      event = this.stripe.parseEvent(raw, signature);
    } catch (err) {
      throw new BadRequestException({
        type: 'invalid_signature',
        title: `Assinatura de webhook inválida: ${(err as Error).message}`,
      });
    }
    const result = await this.stripe.handleEvent(event);
    return { received: true, ...result };
  }
}
