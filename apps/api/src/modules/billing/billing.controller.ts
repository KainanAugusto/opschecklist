import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BillingStripeService } from './billing-stripe.service';
import { BillingService } from './billing.service';
import { checkoutSchema, type CheckoutDto } from './dto';

/**
 * Billing self-service (E08). Admin only (RN-A02: billing é do Admin). Estas
 * rotas continuam acessíveis em modo leitura (allowlist do ReadOnlyGuard) para
 * o Admin poder pagar e sair da degradação.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly stripe: BillingStripeService,
  ) {}

  /** GET /v1/billing/status — plano, limites, uso e situação da conta (RN-I06). */
  @Get('status')
  status(@CurrentUser() auth: AuthContext) {
    return this.billing.getStatus(auth.orgId);
  }

  /** POST /v1/billing/trial — inicia o trial de 14 dias de Pro (RN-I03). */
  @Post('trial')
  trial(@CurrentUser() auth: AuthContext) {
    return this.billing.startTrial(auth.orgId);
  }

  /** POST /v1/billing/checkout — sessão de Checkout do Stripe (S08.1). */
  @Post('checkout')
  checkout(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(checkoutSchema)) dto: CheckoutDto,
  ) {
    return this.stripe.createCheckout(auth.orgId, dto.plan);
  }

  /** POST /v1/billing/portal — sessão do Customer Portal (gerenciar/cancelar). */
  @Post('portal')
  portal(@CurrentUser() auth: AuthContext) {
    return this.stripe.createPortal(auth.orgId);
  }
}
