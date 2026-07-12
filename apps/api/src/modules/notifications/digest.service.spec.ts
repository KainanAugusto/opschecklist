import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Organization, type Unit, type User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { DigestService } from './digest.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Resumo diário do Gestor (E06/S06.4, RN-H02) contra o Postgres real: dispara às
 * 07:00 no fuso da unidade (RN-B03), com pendências de ontem + agenda de hoje;
 * uma vez por unidade × dia (idempotente); só Admin/Gestor ativos vinculados à
 * unidade (RN-A02/A04/H03).
 */

const prisma = new PrismaClient();
const audit = new AuditService(prisma as unknown as PrismaService);
const service = new DigestService(prisma as unknown as PrismaService, audit);

// Fuso America/Sao_Paulo (UTC-3): 07:05 local = 10:05 UTC.
const AT_0705 = new Date('2026-07-13T10:05:00Z');
const AT_1700 = new Date('2026-07-13T20:00:00Z'); // 17:00 local — fora da janela

let org: Organization;
let admin: User;
let manager: User;
let operator: User;
let inactive: User;
let unit: Unit;
let versionId: string;

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Digest Teste', slug: `dig-${uuidv7().slice(0, 8)}` },
  });
  unit = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Restaurante', timezone: 'America/Sao_Paulo' },
  });
  const mk = (name: string, role: 'admin' | 'manager' | 'operator', status: 'active' | 'inactive') =>
    prisma.user.create({ data: { organizationId: org.id, name, role, status } });
  admin = await mk('Dona', 'admin', 'active');
  manager = await mk('Gerente', 'manager', 'active');
  operator = await mk('Operador', 'operator', 'active');
  inactive = await mk('Ex-Gerente', 'manager', 'inactive');
  for (const u of [admin, manager, operator, inactive]) {
    await prisma.userUnit.create({ data: { userId: u.id, unitId: unit.id } });
  }

  const template = await prisma.template.create({
    data: { organizationId: org.id, createdBy: admin.id },
  });
  const version = await prisma.templateVersion.create({
    data: { templateId: template.id, version: 1, name: 'Abertura', createdBy: admin.id },
  });
  versionId = version.id;

  const baseExec = (status: 'missed' | 'scheduled' | 'overdue', date: string) => ({
    organizationId: org.id,
    unitId: unit.id,
    templateVersionId: version.id,
    status,
    scheduledDate: new Date(date),
    windowOpensAt: new Date(`${date}T11:00:00Z`),
    windowClosesAt: new Date(`${date}T12:00:00Z`),
    expiresAt: new Date(`${date}T13:00:00Z`),
    clientUuid: uuidv7(),
  });
  // Pendências de ontem (2026-07-12 local) + agenda de hoje (2026-07-13 local).
  await prisma.execution.create({ data: baseExec('missed', '2026-07-12') });
  await prisma.execution.create({ data: baseExec('overdue', '2026-07-12') });
  await prisma.execution.create({ data: baseExec('scheduled', '2026-07-13') });
  await prisma.execution.create({ data: baseExec('scheduled', '2026-07-13') });
});

afterAll(async () => {
  await prisma.notification.deleteMany({ where: { user: { organizationId: org.id } } });
  await prisma.execution.deleteMany({ where: { organizationId: org.id } });
  await prisma.auditLog.deleteMany({ where: { organizationId: org.id } });
  await prisma.template.updateMany({ where: { organizationId: org.id }, data: { currentVersionId: null } });
  await prisma.templateVersion.deleteMany({ where: { id: versionId } });
  await prisma.template.deleteMany({ where: { organizationId: org.id } });
  await prisma.userUnit.deleteMany({ where: { unitId: unit.id } });
  await prisma.unit.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

const digestsForOrg = () =>
  prisma.notification.findMany({
    where: { type: 'digest.daily', user: { organizationId: org.id } },
  });

describe('janela das 07:00 no fuso da unidade (RN-B03/H02)', () => {
  it('não dispara fora da janela das 07h', async () => {
    const r = await service.runDailyDigests(AT_1700);
    // Pode processar outras unidades do banco, mas nada para a nossa org.
    expect(await digestsForOrg()).toHaveLength(0);
    expect(r.sent).toBeGreaterThanOrEqual(0);
  });

  it('às 07:00 locais envia para Admin/Gestor ativos vinculados; ignora operador e inativo', async () => {
    await service.runDailyDigests(AT_0705);
    const digests = await digestsForOrg();
    const recipientIds = digests.map((d) => d.userId).sort();
    expect(recipientIds).toEqual([admin.id, manager.id].sort());
    // operador (papel) e ex-gerente (inativo) não recebem (RN-A02/H03).
    expect(recipientIds).not.toContain(operator.id);
    expect(recipientIds).not.toContain(inactive.id);
  });

  it('payload traz pendências de ontem + agenda de hoje', async () => {
    const digest = (await digestsForOrg())[0]!;
    const p = digest.payload as Record<string, number | string>;
    expect(p.unitName).toBe('Restaurante');
    expect(p.date).toBe('2026-07-13');
    expect(p.missedYesterday).toBe(1);
    expect(p.overdueOpen).toBe(1);
    expect(p.todayTotal).toBe(2);
    expect(p.todayScheduled).toBe(2);
  });

  it('idempotente: rodar de novo no mesmo dia local não reenvia', async () => {
    const before = (await digestsForOrg()).length;
    await service.runDailyDigests(AT_0705);
    const after = (await digestsForOrg()).length;
    expect(after).toBe(before);
  });
});
