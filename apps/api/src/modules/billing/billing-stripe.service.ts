import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { $Enums, type Prisma } from '@prisma/client';
import Stripe from 'stripe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BillingService } from './billing.service';

type Plan = $Enums.Plan;
type SubStatus = $Enums.SubscriptionStatus;

/** Forma mínima de um evento Stripe que consumimos (webhook). */
interface StripeEventLike {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

/**
 * Integração Stripe (E08/S08.1): Checkout, Customer Portal e webhooks idempotentes
 * do ciclo de vida da assinatura (RN-I01/I03/I04). Config-gated: sem
 * `STRIPE_SECRET_KEY` os endpoints de sessão devolvem `billing_not_configured`,
 * mas o processamento de webhook (state machine) continua verificável.
 */
@Injectable()
export class BillingStripeService {
  private readonly logger = new Logger(BillingStripeService.name);
  private readonly stripe: Stripe | null;
  private readonly webhookSecret: string | undefined;
  private readonly webOrigin: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
  ) {
    const key = config.get<string>('STRIPE_SECRET_KEY');
    this.stripe = key ? new Stripe(key) : null;
    this.webhookSecret = config.get<string>('STRIPE_WEBHOOK_SECRET');
    this.webOrigin = config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3000';
  }

  get enabled(): boolean {
    return this.stripe != null;
  }

  // ————————————————————————————— Checkout / Portal —————————————————————————————

  /** Cria a sessão de Checkout para assinar/trocar de plano (S08.1). */
  async createCheckout(orgId: string, plan: 'starter' | 'pro'): Promise<{ url: string }> {
    const stripe = this.requireStripe();
    const price = this.priceFor(plan);
    if (!price) {
      throw new BadRequestException({
        type: 'price_not_configured',
        title: `Preço do plano ${plan} não configurado`,
      });
    }
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      include: { subscription: true },
    });
    const usage = await this.billing.getUsage(orgId);
    const quantity = Math.max(1, usage.units);

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      client_reference_id: orgId,
      customer: org.subscription?.stripeCustomerId ?? undefined,
      line_items: [{ price, quantity }],
      subscription_data: { metadata: { orgId, plan } },
      metadata: { orgId, plan },
      success_url: `${this.webOrigin}/plano?checkout=success`,
      cancel_url: `${this.webOrigin}/plano?checkout=cancel`,
    });
    if (!session.url) {
      throw new BadRequestException({
        type: 'checkout_failed',
        title: 'Não foi possível iniciar o checkout',
      });
    }
    return { url: session.url };
  }

  /** Cria a sessão do Customer Portal para gerenciar/cancelar (S08.1, RN-I04). */
  async createPortal(orgId: string): Promise<{ url: string }> {
    const stripe = this.requireStripe();
    const sub = await this.prisma.subscription.findUnique({ where: { organizationId: orgId } });
    if (!sub?.stripeCustomerId) {
      throw new BadRequestException({
        type: 'no_customer',
        title: 'Nenhuma assinatura ativa para gerenciar',
      });
    }
    const session = await stripe.billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${this.webOrigin}/plano`,
    });
    return { url: session.url };
  }

  // ————————————————————————————————— Webhook —————————————————————————————————

  /**
   * Valida a assinatura (quando há `STRIPE_WEBHOOK_SECRET`) e devolve o evento.
   * Em dev sem segredo, faz o parse direto do corpo (não confiável) — a app loga.
   */
  parseEvent(rawBody: Buffer, signature: string | undefined): StripeEventLike {
    if (this.stripe && this.webhookSecret && signature) {
      return this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.webhookSecret,
      ) as unknown as StripeEventLike;
    }
    this.logger.warn('Webhook sem verificação de assinatura (STRIPE_WEBHOOK_SECRET ausente).');
    return JSON.parse(rawBody.toString('utf8')) as StripeEventLike;
  }

  /**
   * Processa um evento de ciclo de vida de forma **idempotente** por `event.id`
   * (RN-I06). Reprocessar o mesmo evento não muda nada.
   */
  async handleEvent(event: StripeEventLike): Promise<{ handled: boolean; duplicate?: boolean }> {
    const seen = await this.prisma.processedWebhook.findUnique({ where: { id: event.id } });
    if (seen) return { handled: false, duplicate: true };
    await this.prisma.processedWebhook.create({ data: { id: event.id, type: event.type } });

    const obj = event.data.object;
    switch (event.type) {
      case 'checkout.session.completed':
        await this.onCheckoutCompleted(obj);
        break;
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await this.onSubscriptionEvent(obj, event.type === 'customer.subscription.deleted');
        break;
      case 'invoice.payment_failed':
        await this.onPaymentFailed(obj);
        break;
      case 'invoice.payment_succeeded':
        await this.onPaymentSucceeded(obj);
        break;
      default:
        this.logger.debug(`Evento Stripe ignorado: ${event.type}`);
        return { handled: false };
    }
    return { handled: true };
  }

  // — handlers —

  private async onCheckoutCompleted(obj: Record<string, unknown>): Promise<void> {
    const orgId = await this.resolveOrgId(obj);
    if (!orgId) return;
    const customer = strOrNull(obj.customer);
    const subscriptionId = strOrNull(obj.subscription);
    const plan = this.planFromMetadata(obj);
    await this.upsertMirror(orgId, {
      stripeCustomerId: customer,
      stripeSubscriptionId: subscriptionId,
      status: 'active',
    });
    if (plan) await this.prisma.organization.update({ where: { id: orgId }, data: { plan } });
    await this.billing.computeAndApply(orgId);
    await this.recordAudit(orgId, 'billing.checkout_completed', { plan });
  }

  private async onSubscriptionEvent(obj: Record<string, unknown>, deleted: boolean): Promise<void> {
    const orgId = await this.resolveOrgId(obj);
    if (!orgId) return;
    const status: SubStatus = deleted ? 'canceled' : mapStatus(String(obj.status ?? ''));
    const plan = this.planFromStripeSubscription(obj) ?? this.planFromMetadata(obj);
    const now = new Date();
    const existing = await this.prisma.subscription.findUnique({
      where: { organizationId: orgId },
    });

    await this.upsertMirror(orgId, {
      stripeCustomerId: strOrNull(obj.customer),
      stripeSubscriptionId: strOrNull(obj.id),
      status,
      currentPeriodEnd: numToDate(obj.current_period_end),
      unitQuantity: quantityFrom(obj),
      // Dunning começa quando entra em past_due/unpaid; recuperação limpa os carimbos.
      pastDueSince:
        status === 'past_due' || status === 'unpaid' ? (existing?.pastDueSince ?? now) : null,
      readOnlySince:
        status === 'active' || status === 'trialing' ? null : (existing?.readOnlySince ?? null),
    });
    // Assinatura ativa/trial dita o plano; cancelada deixa o ciclo de vida degradar p/ Free.
    if (plan && (status === 'active' || status === 'trialing')) {
      await this.prisma.organization.update({ where: { id: orgId }, data: { plan } });
    }
    await this.billing.computeAndApply(orgId, now);
    await this.recordAudit(orgId, 'billing.subscription_updated', { status, plan });
  }

  private async onPaymentFailed(obj: Record<string, unknown>): Promise<void> {
    const orgId = await this.resolveOrgId(obj);
    if (!orgId) return;
    const now = new Date();
    const existing = await this.prisma.subscription.findUnique({
      where: { organizationId: orgId },
    });
    if (!existing) return;
    await this.prisma.subscription.update({
      where: { organizationId: orgId },
      data: { status: 'past_due', pastDueSince: existing.pastDueSince ?? now },
    });
    await this.billing.computeAndApply(orgId, now);
    await this.recordAudit(orgId, 'billing.payment_failed', {});
  }

  private async onPaymentSucceeded(obj: Record<string, unknown>): Promise<void> {
    const orgId = await this.resolveOrgId(obj);
    if (!orgId) return;
    const existing = await this.prisma.subscription.findUnique({
      where: { organizationId: orgId },
    });
    if (!existing) return;
    await this.prisma.subscription.update({
      where: { organizationId: orgId },
      data: { status: 'active', pastDueSince: null, readOnlySince: null },
    });
    await this.billing.computeAndApply(orgId);
    await this.recordAudit(orgId, 'billing.payment_succeeded', {});
  }

  // — helpers —

  private requireStripe(): Stripe {
    if (!this.stripe) {
      throw new BadRequestException({
        type: 'billing_not_configured',
        title: 'Billing indisponível: Stripe não configurado neste ambiente.',
      });
    }
    return this.stripe;
  }

  private priceFor(plan: 'starter' | 'pro'): string | undefined {
    return this.config.get<string>(plan === 'pro' ? 'STRIPE_PRICE_PRO' : 'STRIPE_PRICE_STARTER');
  }

  private planFromMetadata(obj: Record<string, unknown>): Plan | null {
    const meta = obj.metadata as Record<string, unknown> | undefined;
    const p = meta?.plan;
    return p === 'pro' || p === 'starter' || p === 'free' ? p : null;
  }

  private planFromStripeSubscription(obj: Record<string, unknown>): Plan | null {
    const items = obj.items as { data?: Array<{ price?: { id?: string } }> } | undefined;
    const priceId = items?.data?.[0]?.price?.id;
    if (!priceId) return null;
    if (priceId === this.config.get<string>('STRIPE_PRICE_PRO')) return 'pro';
    if (priceId === this.config.get<string>('STRIPE_PRICE_STARTER')) return 'starter';
    return null;
  }

  /** Resolve a organização do evento por metadata/client_reference_id ou pelo customer. */
  private async resolveOrgId(obj: Record<string, unknown>): Promise<string | null> {
    const meta = obj.metadata as Record<string, unknown> | undefined;
    if (typeof meta?.orgId === 'string') return meta.orgId;
    if (typeof obj.client_reference_id === 'string') return obj.client_reference_id;
    const customer = strOrNull(obj.customer);
    if (customer) {
      const sub = await this.prisma.subscription.findFirst({
        where: { stripeCustomerId: customer },
        select: { organizationId: true },
      });
      return sub?.organizationId ?? null;
    }
    return null;
  }

  private async upsertMirror(
    orgId: string,
    data: {
      stripeCustomerId?: string | null;
      stripeSubscriptionId?: string | null;
      status: SubStatus;
      currentPeriodEnd?: Date | null;
      unitQuantity?: number;
      pastDueSince?: Date | null;
      readOnlySince?: Date | null;
    },
  ): Promise<void> {
    await this.prisma.subscription.upsert({
      where: { organizationId: orgId },
      create: {
        organizationId: orgId,
        stripeCustomerId: data.stripeCustomerId ?? null,
        stripeSubscriptionId: data.stripeSubscriptionId ?? null,
        status: data.status,
        currentPeriodEnd: data.currentPeriodEnd ?? null,
        unitQuantity: data.unitQuantity ?? 1,
        pastDueSince: data.pastDueSince ?? null,
        readOnlySince: data.readOnlySince ?? null,
      },
      update: {
        ...(data.stripeCustomerId !== undefined ? { stripeCustomerId: data.stripeCustomerId } : {}),
        ...(data.stripeSubscriptionId !== undefined
          ? { stripeSubscriptionId: data.stripeSubscriptionId }
          : {}),
        status: data.status,
        ...(data.currentPeriodEnd !== undefined ? { currentPeriodEnd: data.currentPeriodEnd } : {}),
        ...(data.unitQuantity !== undefined ? { unitQuantity: data.unitQuantity } : {}),
        ...(data.pastDueSince !== undefined ? { pastDueSince: data.pastDueSince } : {}),
        ...(data.readOnlySince !== undefined ? { readOnlySince: data.readOnlySince } : {}),
      },
    });
  }

  private recordAudit(orgId: string, action: string, diff: Record<string, unknown>): Promise<void> {
    return this.audit.record({
      orgId,
      actorId: null,
      action,
      entityType: 'organization',
      entityId: orgId,
      diff: diff as Prisma.InputJsonValue,
    });
  }
}

// — normalizações —

const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numToDate = (v: unknown): Date | null => (typeof v === 'number' ? new Date(v * 1000) : null);
const quantityFrom = (obj: Record<string, unknown>): number => {
  const items = obj.items as { data?: Array<{ quantity?: number }> } | undefined;
  return items?.data?.[0]?.quantity ?? 1;
};

/** Mapeia o status Stripe para o enum local (doc 04 subscriptions). */
function mapStatus(stripeStatus: string): SubStatus {
  switch (stripeStatus) {
    case 'active':
      return 'active';
    case 'trialing':
      return 'trialing';
    case 'past_due':
      return 'past_due';
    case 'unpaid':
      return 'unpaid';
    case 'canceled':
    case 'incomplete_expired':
      return 'canceled';
    default:
      return 'incomplete';
  }
}
