import { afterAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { AuthService } from './auth.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * S01.1 — registro conta→org→unidade + credenciais (RN-A01/A03/A05/B03).
 * Integração contra o Postgres real.
 */

const prisma = new PrismaClient();
const service = new AuthService(prisma as unknown as PrismaService);

const email = `dono+${Date.now()}@teste.com`;
const createdOrgIds: string[] = [];

async function cleanupOrg(orgId: string) {
  await prisma.userUnit.deleteMany({ where: { unit: { organizationId: orgId } } });
  await prisma.unit.deleteMany({ where: { organizationId: orgId } });
  await prisma.user.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
}

afterAll(async () => {
  for (const id of createdOrgIds) await cleanupOrg(id);
  await prisma.$disconnect();
});

describe('AuthService.register (S01.1)', () => {
  it('cria conta Admin ativa + organização + 1ª unidade com fuso (RN-B03)', async () => {
    const { organization, user, unit } = await service.register({
      name: 'Ricardo',
      email,
      password: 'senha-forte-123',
      organizationName: 'Restaurante do Ricardo',
      unitName: 'Loja Centro',
      timezone: 'America/Sao_Paulo',
      locale: 'pt-BR',
    });
    createdOrgIds.push(organization.id);

    expect(user.role).toBe('admin');
    expect(user.status).toBe('active');
    expect(user.passwordHash).toBeTruthy();
    expect(user.passwordHash).not.toContain('senha-forte-123'); // hasheada
    expect(organization.slug).toBe('restaurante-do-ricardo');
    expect(unit.timezone).toBe('America/Sao_Paulo');

    const link = await prisma.userUnit.findUnique({
      where: { userId_unitId: { userId: user.id, unitId: unit.id } },
    });
    expect(link).not.toBeNull();
  });

  it('gera slug único quando o nome da organização repete', async () => {
    const { organization } = await service.register({
      name: 'Outra',
      email: `outro+${Date.now()}@teste.com`,
      password: 'senha-forte-123',
      organizationName: 'Restaurante do Ricardo',
      unitName: 'Loja 2',
      timezone: 'America/Sao_Paulo',
      locale: 'pt-BR',
    });
    createdOrgIds.push(organization.id);
    expect(organization.slug).toMatch(/^restaurante-do-ricardo-\d+$/);
  });
});

describe('AuthService.validateCredentials (RN-A05)', () => {
  it('valida a senha correta e rejeita a errada', async () => {
    const ok = await service.validateCredentials(email, 'senha-forte-123');
    expect(ok).not.toBeNull();
    expect(ok?.email).toBe(email);

    const bad = await service.validateCredentials(email, 'senha-errada');
    expect(bad).toBeNull();
  });

  it('mesmo e-mail em organizações diferentes: a senha desempata', async () => {
    const shared = `multi+${Date.now()}@teste.com`;
    const a = await service.register({
      name: 'A',
      email: shared,
      password: 'senha-da-org-A-1',
      organizationName: 'Org A',
      unitName: 'U',
      timezone: 'America/Sao_Paulo',
      locale: 'pt-BR',
    });
    const b = await service.register({
      name: 'B',
      email: shared,
      password: 'senha-da-org-B-2',
      organizationName: 'Org B',
      unitName: 'U',
      timezone: 'America/Sao_Paulo',
      locale: 'pt-BR',
    });
    createdOrgIds.push(a.organization.id, b.organization.id);

    const asA = await service.validateCredentials(shared, 'senha-da-org-A-1');
    const asB = await service.validateCredentials(shared, 'senha-da-org-B-2');
    expect(asA?.organizationId).toBe(a.organization.id);
    expect(asB?.organizationId).toBe(b.organization.id);
  });
});
