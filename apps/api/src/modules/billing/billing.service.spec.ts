import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { BillingService } from './billing.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { ConfigService } from '@nestjs/config';

/**
 * Billing server-side (E08/S08.2) contra o Postgres real: status/uso × limites
 * (RN-I02/I06), trial de 14 dias (RN-I03) e o ciclo de vida (trial→free,
 * over-limit→leitura, dunning→leitura→arquivada — RN-I03/I05).
 */

const prisma = new PrismaClient();
const config = { get: () => undefined } as unknown as ConfigService;
const audit = new AuditService(prisma as unknown as PrismaService);
const service = new BillingService(prisma as unknown as PrismaService, config, audit);

const DAY = 24 * 60 * 60 * 1000;
let orgId: string;

async function seedOrg(overrides: Record<string, unknown> = {}) {
  const org = await prisma.organization.create({
    data: { name: 'Billing Teste', slug: `bil-${uuidv7().slice(0, 8)}`, ...overrides },
  });
  await prisma.unit.create({ data: { organizationId: org.id, name: 'Loja', timezone: 'UTC' } });
  await prisma.user.create({
    data: { organizationId: org.id, name: 'Admin', role: 'admin', status: 'active' },
  });
  return org.id;
}

async function addUsers(n: number) {
  await prisma.user.createMany({
    data: Array.from({ length: n }, (_, i) => ({
      organizationId: orgId,
      name: `U${i}`,
      role: 'operator' as const,
      status: 'active' as const,
    })),
  });
}

beforeEach(async () => {
  orgId = await seedOrg();
});

afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
  await prisma.subscription.deleteMany({ where: { organizationId: orgId } });
  await prisma.user.deleteMany({ where: { organizationId: orgId } });
  await prisma.unit.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

describe('status e uso (RN-I06/I02)', () => {
  it('org nova: Free, ativa, com limites e uso corrente', async () => {
    const s = await service.getStatus(orgId);
    expect(s.plan).toBe('free');
    expect(s.accountStatus).toBe('active');
    expect(s.limits.maxUsers).toBe(5);
    expect(s.limits.pdfExport).toBe(false);
    expect(s.usage.units).toBe(1);
    expect(s.usage.users).toBe(1);
    expect(s.trialUsed).toBe(false);
  });
});

describe('trial (RN-I03)', () => {
  it('inicia 14 dias de Pro e não pode iniciar de novo', async () => {
    const s = await service.startTrial(orgId);
    expect(s.plan).toBe('pro');
    expect(s.trialUsed).toBe(true);
    expect(s.trialEndsAt).not.toBeNull();

    await expect(service.startTrial(orgId)).rejects.toThrow();
  });
});

describe('ciclo de vida — trial (RN-I03)', () => {
  it('trial expirado dentro dos limites → degrada para Free, ativa', async () => {
    await prisma.organization.update({
      where: { id: orgId },
      data: { plan: 'pro', trialEndsAt: new Date(Date.now() - DAY) },
    });
    const state = await service.computeAndApply(orgId);
    expect(state.plan).toBe('free');
    expect(state.status).toBe('active');
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.plan).toBe('free');
  });

  it('trial expirado excedendo limites → modo leitura (RN-I03)', async () => {
    await addUsers(6); // 1 + 6 = 7 > 5
    await prisma.organization.update({
      where: { id: orgId },
      data: { plan: 'pro', trialEndsAt: new Date(Date.now() - DAY) },
    });
    const state = await service.computeAndApply(orgId);
    expect(state.status).toBe('read_only');
    expect(state.exceeded).toContain('users');
    await expect(service.assertWritable(orgId)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('ciclo de vida — inadimplência (RN-I05)', () => {
  it('past_due além do dunning → leitura; recuperação volta a ativa', async () => {
    await prisma.organization.update({ where: { id: orgId }, data: { plan: 'pro' } });
    await prisma.subscription.create({
      data: {
        organizationId: orgId,
        status: 'past_due',
        pastDueSince: new Date(Date.now() - 20 * DAY), // além dos 14d de dunning
      },
    });
    const state = await service.computeAndApply(orgId);
    expect(state.status).toBe('read_only');
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { organizationId: orgId } });
    expect(sub.readOnlySince).not.toBeNull(); // relógio dos 60d começou

    // Pagamento volta: ativa de novo.
    await prisma.subscription.update({
      where: { organizationId: orgId },
      data: { status: 'active', pastDueSince: null, readOnlySince: null },
    });
    const recovered = await service.computeAndApply(orgId);
    expect(recovered.status).toBe('active');
  });
});

describe('enforcement de limite (RN-I02/I06)', () => {
  it('assertWithinLimit barra o 6º usuário no Free', async () => {
    await addUsers(4); // 1 + 4 = 5 (no limite)
    await expect(service.assertWithinLimit(orgId, 'users', 6)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await service.assertWithinLimit(orgId, 'users', 5); // no limite: ok (não lança)
  });

  it('runLifecycle avalia orgs com assinatura/trial', async () => {
    await prisma.organization.update({
      where: { id: orgId },
      data: { plan: 'pro', trialEndsAt: new Date(Date.now() - DAY) },
    });
    const r = await service.runLifecycle();
    expect(r.processed).toBeGreaterThanOrEqual(1);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.plan).toBe('free');
  });
});
