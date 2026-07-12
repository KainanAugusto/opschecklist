import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { BillingService } from './billing.service';
import { PlanLimitGuard } from './plan-limit.guard';
import { PLAN_LIMIT_KEY } from './plan-limit.decorator';
import { ReadOnlyGuard } from './read-only.guard';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { ConfigService } from '@nestjs/config';
import type { TokensService } from '../auth/tokens.service';

/**
 * Guards de billing (E08/S08.2): modo leitura (RN-I03/I06) e limite do plano
 * (RN-I02) — o enforcement é server-side.
 */

const prisma = new PrismaClient();
const config = { get: () => undefined } as unknown as ConfigService;
const audit = new AuditService(prisma as unknown as PrismaService);
const billing = new BillingService(prisma as unknown as PrismaService, config, audit);

let orgId: string;

/** Contexto HTTP falso para exercitar os guards sem subir o Nest inteiro. */
function ctx(req: unknown, handlerMeta?: unknown): ExecutionContext {
  const handler = () => undefined;
  if (handlerMeta !== undefined) Reflect.defineMetadata(PLAN_LIMIT_KEY, handlerMeta, handler);
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => class {},
  } as unknown as ExecutionContext;
}

beforeEach(async () => {
  const org = await prisma.organization.create({
    data: { name: 'Guard Teste', slug: `grd-${uuidv7().slice(0, 8)}` },
  });
  orgId = org.id;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

describe('ReadOnlyGuard (RN-I03/I06)', () => {
  // TokensService stub: decodifica qualquer Bearer para a org do teste.
  const tokens = {
    verifyAccess: () => ({ sub: 'u', org: orgId, role: 'admin' }),
  } as unknown as TokensService;
  const guard = new ReadOnlyGuard(tokens, prisma as unknown as PrismaService);
  const req = (method: string, url: string) => ({
    method,
    originalUrl: url,
    url,
    headers: { authorization: 'Bearer x' },
  });

  it('deixa passar GET mesmo em modo leitura', async () => {
    await prisma.organization.update({
      where: { id: orgId },
      data: { accountStatus: 'read_only' },
    });
    expect(await guard.canActivate(ctx(req('GET', '/v1/executions')))).toBe(true);
  });

  it('bloqueia POST de mutação quando a conta está em leitura', async () => {
    await prisma.organization.update({
      where: { id: orgId },
      data: { accountStatus: 'read_only' },
    });
    await expect(guard.canActivate(ctx(req('POST', '/v1/sync/mutations')))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('permite rotas de billing/auth mesmo em leitura (para pagar/sair)', async () => {
    await prisma.organization.update({
      where: { id: orgId },
      data: { accountStatus: 'read_only' },
    });
    expect(await guard.canActivate(ctx(req('POST', '/v1/billing/checkout')))).toBe(true);
    expect(await guard.canActivate(ctx(req('POST', '/v1/auth/refresh')))).toBe(true);
  });

  it('conta ativa: mutação passa normalmente', async () => {
    expect(await guard.canActivate(ctx(req('POST', '/v1/sync/mutations')))).toBe(true);
  });
});

describe('PlanLimitGuard (RN-I02)', () => {
  const guard = new PlanLimitGuard(new Reflector(), billing);

  it('barra o convite que estouraria o teto de usuários do Free', async () => {
    // 5 usuários ativos = no limite; o próximo convite (projeção 6) estoura.
    await prisma.user.createMany({
      data: Array.from({ length: 5 }, (_, i) => ({
        organizationId: orgId,
        name: `U${i}`,
        role: 'operator' as const,
        status: 'active' as const,
      })),
    });
    const req = { auth: { orgId, userId: 'u', role: 'admin' }, params: {}, body: {} };
    await expect(guard.canActivate(ctx(req, 'users'))).rejects.toMatchObject({
      response: { type: 'plan_limit_exceeded' },
    });
  });

  it('dentro do limite: passa', async () => {
    await prisma.user.create({
      data: { organizationId: orgId, name: 'A', role: 'admin', status: 'active' },
    });
    const req = { auth: { orgId, userId: 'u', role: 'admin' }, params: {}, body: {} };
    expect(await guard.canActivate(ctx(req, 'users'))).toBe(true);
  });
});
