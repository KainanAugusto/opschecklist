import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { BillingStripeService } from './billing-stripe.service';
import { BillingService } from './billing.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { ConfigService } from '@nestjs/config';

/**
 * Webhooks Stripe (E08/S08.1) contra o Postgres real: idempotência por event.id
 * (RN-I06), espelho da assinatura e transições de plano/situação. Sem chave
 * Stripe → checkout/portal devolvem `billing_not_configured`.
 */

const prisma = new PrismaClient();
// Config com os price ids mapeados, mas SEM secret key (Stripe desligado).
const config = {
  get: (k: string) =>
    k === 'STRIPE_PRICE_PRO'
      ? 'price_pro_test'
      : k === 'STRIPE_PRICE_STARTER'
        ? 'price_starter_test'
        : undefined,
} as unknown as ConfigService;
const audit = new AuditService(prisma as unknown as PrismaService);
const billing = new BillingService(prisma as unknown as PrismaService, config, audit);
const stripe = new BillingStripeService(prisma as unknown as PrismaService, config, audit, billing);

const DAY = 24 * 60 * 60 * 1000;
let orgId: string;
const evId = () => `evt_${uuidv7()}`;

const subEvent = (type: string, status: string, extra: Record<string, unknown> = {}) => ({
  id: evId(),
  type,
  data: {
    object: {
      id: `sub_${orgId.slice(0, 8)}`,
      customer: `cus_${orgId.slice(0, 8)}`,
      status,
      metadata: { orgId, plan: 'pro' },
      items: { data: [{ price: { id: 'price_pro_test' }, quantity: 2 }] },
      current_period_end: Math.floor((Date.now() + 30 * DAY) / 1000),
      ...extra,
    },
  },
});

beforeEach(async () => {
  const org = await prisma.organization.create({
    data: { name: 'Stripe Teste', slug: `stp-${uuidv7().slice(0, 8)}` },
  });
  orgId = org.id;
  await prisma.unit.create({ data: { organizationId: orgId, name: 'Loja', timezone: 'UTC' } });
});

afterEach(async () => {
  await prisma.processedWebhook.deleteMany({ where: { id: { startsWith: 'evt_' } } });
  await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
  await prisma.subscription.deleteMany({ where: { organizationId: orgId } });
  await prisma.unit.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

describe('checkout/portal gating (S08.1)', () => {
  it('sem STRIPE_SECRET_KEY, checkout devolve billing_not_configured', async () => {
    expect(stripe.enabled).toBe(false);
    await expect(stripe.createCheckout(orgId, 'pro')).rejects.toMatchObject({
      response: { type: 'billing_not_configured' },
    });
  });
});

describe('webhook — assinatura ativa (RN-I01)', () => {
  it('subscription.created ativa → plano Pro, assinatura ativa, conta ativa', async () => {
    const r = await stripe.handleEvent(subEvent('customer.subscription.created', 'active'));
    expect(r.handled).toBe(true);

    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.plan).toBe('pro');
    expect(org.accountStatus).toBe('active');
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { organizationId: orgId } });
    expect(sub.status).toBe('active');
    expect(sub.unitQuantity).toBe(2);
    expect(sub.stripeCustomerId).toBe(`cus_${orgId.slice(0, 8)}`);
  });

  it('idempotente: reprocessar o MESMO event.id não altera nada', async () => {
    const event = subEvent('customer.subscription.created', 'active');
    await stripe.handleEvent(event);
    const dup = await stripe.handleEvent(event);
    expect(dup.duplicate).toBe(true);
    // só um registro de webhook processado para esse id
    expect(await prisma.processedWebhook.count({ where: { id: event.id } })).toBe(1);
  });
});

describe('webhook — inadimplência (RN-I05)', () => {
  it('payment_failed marca past_due com carimbo de dunning', async () => {
    await stripe.handleEvent(subEvent('customer.subscription.created', 'active'));
    const r = await stripe.handleEvent({
      id: evId(),
      type: 'invoice.payment_failed',
      data: { object: { customer: `cus_${orgId.slice(0, 8)}`, metadata: { orgId } } },
    });
    expect(r.handled).toBe(true);
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { organizationId: orgId } });
    expect(sub.status).toBe('past_due');
    expect(sub.pastDueSince).not.toBeNull();
  });

  it('payment_succeeded recupera para ativa e limpa carimbos', async () => {
    await stripe.handleEvent(subEvent('customer.subscription.created', 'active'));
    await prisma.subscription.update({
      where: { organizationId: orgId },
      data: {
        status: 'past_due',
        pastDueSince: new Date(Date.now() - 20 * DAY),
        readOnlySince: new Date(),
      },
    });
    await stripe.handleEvent({
      id: evId(),
      type: 'invoice.payment_succeeded',
      data: { object: { customer: `cus_${orgId.slice(0, 8)}`, metadata: { orgId } } },
    });
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { organizationId: orgId } });
    expect(sub.status).toBe('active');
    expect(sub.pastDueSince).toBeNull();
    expect(sub.readOnlySince).toBeNull();
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.accountStatus).toBe('active');
  });
});

describe('webhook — cancelamento (RN-I04)', () => {
  it('subscription.deleted → cancelada; ciclo de vida degrada para Free', async () => {
    await stripe.handleEvent(subEvent('customer.subscription.created', 'active'));
    await stripe.handleEvent(subEvent('customer.subscription.deleted', 'canceled'));
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { organizationId: orgId } });
    expect(sub.status).toBe('canceled');
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.plan).toBe('free'); // sem assinatura vigente, degrada
  });
});
