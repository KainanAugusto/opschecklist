import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { UnitsService } from './units.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Unidades e setores (RN-B02/B03) contra o Postgres real — habilitam o wizard
 * (S01.2). Escopo por organização (NFR-05).
 */

const prisma = new PrismaClient();
const audit = new AuditService(prisma as unknown as PrismaService);
const service = new UnitsService(prisma as unknown as PrismaService, audit);

let orgId: string;
let adminId: string;
let unitId: string;

beforeEach(async () => {
  const org = await prisma.organization.create({
    data: { name: 'Units Teste', slug: `unt-${uuidv7().slice(0, 8)}` },
  });
  orgId = org.id;
  const admin = await prisma.user.create({
    data: { organizationId: orgId, name: 'Admin', role: 'admin', status: 'active' },
  });
  adminId = admin.id;
  const unit = await prisma.unit.create({
    data: { organizationId: orgId, name: 'Loja', timezone: 'UTC' },
  });
  unitId = unit.id;
});

afterEach(async () => {
  await prisma.sector.deleteMany({ where: { unitId } });
  await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
  await prisma.unit.deleteMany({ where: { organizationId: orgId } });
  await prisma.user.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

describe('update (RN-B03)', () => {
  it('renomeia e troca o fuso; audita', async () => {
    const u = await service.update(orgId, adminId, unitId, {
      name: 'Matriz',
      timezone: 'America/Sao_Paulo',
    });
    expect(u.name).toBe('Matriz');
    expect(u.timezone).toBe('America/Sao_Paulo');
    const log = await prisma.auditLog.findFirst({
      where: { organizationId: orgId, action: 'unit.updated' },
    });
    expect(log).not.toBeNull();
  });

  it('unidade de outra organização → não encontrada (NFR-05)', async () => {
    await expect(service.update(uuidv7(), adminId, unitId, { name: 'X' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('setores (RN-B02)', () => {
  it('cria setores posicionados e remove', async () => {
    const a = await service.addSector(orgId, adminId, unitId, { name: 'Cozinha' });
    const b = await service.addSector(orgId, adminId, unitId, { name: 'Salão' });
    expect(a.name).toBe('Cozinha');
    expect(b.name).toBe('Salão');

    const sectors = await prisma.sector.findMany({
      where: { unitId },
      orderBy: { position: 'asc' },
    });
    expect(sectors.map((s) => s.position)).toEqual([0, 1]);

    await service.removeSector(orgId, adminId, unitId, a.id);
    expect(await prisma.sector.count({ where: { unitId } })).toBe(1);
  });

  it('remover setor inexistente → NotFound', async () => {
    await expect(service.removeSector(orgId, adminId, unitId, uuidv7())).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
