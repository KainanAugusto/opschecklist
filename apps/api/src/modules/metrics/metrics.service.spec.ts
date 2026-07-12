import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Organization, type Unit, type User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { MetricsService } from './metrics.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Painel consolidado (E06/S06.1) contra o Postgres real: conformidade e
 * pontualidade por unidade (RN-E10), ranking pior-primeiro, drill-down até a
 * execução e escopo por papel (RN-A04): Gestor só enxerga as unidades a que
 * pertence.
 */

const prisma = new PrismaClient();
const service = new MetricsService(prisma as unknown as PrismaService);

let org: Organization;
let admin: User;
let manager: User;
let unitA: Unit;
let unitB: Unit;
let versionId: string;
let itemIds: string[] = [];

const FILTERS = { from: '2026-07-01', to: '2026-07-31' };
const asAdmin = () => ({ userId: admin.id, role: 'admin' as const });
const asManager = () => ({ userId: manager.id, role: 'manager' as const });

async function makeExecution(
  unitId: string,
  status: 'completed' | 'completed_late' | 'missed',
  answers: ('pass' | 'fail')[],
) {
  const exec = await prisma.execution.create({
    data: {
      organizationId: org.id,
      unitId,
      templateVersionId: versionId,
      status,
      scheduledDate: new Date('2026-07-10'),
      windowOpensAt: new Date('2026-07-10T08:00:00Z'),
      windowClosesAt: new Date('2026-07-10T09:00:00Z'),
      expiresAt: new Date('2026-07-10T10:00:00Z'),
      completedAt: status === 'missed' ? null : new Date('2026-07-10T08:30:00Z'),
      clientUuid: uuidv7(),
    },
  });
  for (let i = 0; i < answers.length; i++) {
    await prisma.answer.create({
      data: {
        executionId: exec.id,
        templateItemId: itemIds[i]!,
        value: answers[i] === 'pass',
        result: answers[i]!,
        answeredBy: admin.id,
        deviceTime: new Date('2026-07-10T08:30:00Z'),
      },
    });
  }
  return exec;
}

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Métricas Teste', slug: `met-${uuidv7().slice(0, 8)}` },
  });
  admin = await prisma.user.create({
    data: { organizationId: org.id, name: 'Admin', role: 'admin', status: 'active' },
  });
  manager = await prisma.user.create({
    data: { organizationId: org.id, name: 'Gestor', role: 'manager', status: 'active' },
  });
  unitA = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Loja A', timezone: 'UTC' },
  });
  unitB = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Loja B', timezone: 'UTC' },
  });
  // Gestor pertence só à Loja A (RN-A04).
  await prisma.userUnit.create({ data: { userId: manager.id, unitId: unitA.id } });

  const template = await prisma.template.create({
    data: { organizationId: org.id, createdBy: admin.id },
  });
  const version = await prisma.templateVersion.create({
    data: { templateId: template.id, version: 1, name: 'Abertura', createdBy: admin.id },
  });
  versionId = version.id;
  const i1 = await prisma.templateItem.create({
    data: {
      templateVersionId: version.id,
      position: 0,
      type: 'yes_no',
      label: 'Item 1',
      config: {},
    },
  });
  const i2 = await prisma.templateItem.create({
    data: {
      templateVersionId: version.id,
      position: 1,
      type: 'yes_no',
      label: 'Item 2',
      config: {},
    },
  });
  itemIds = [i1.id, i2.id];

  // Loja A: 100% + 50% + perdida → conformidade 0.5; pontualidade 1/3.
  await makeExecution(unitA.id, 'completed', ['pass', 'pass']);
  await makeExecution(unitA.id, 'completed_late', ['pass', 'fail']);
  await makeExecution(unitA.id, 'missed', []);
  // Loja B: 100% → conformidade 1.0; pontualidade 1/1.
  await makeExecution(unitB.id, 'completed', ['pass', 'pass']);

  // NCs da Loja A: 1 aberta + 1 em tratamento vencida.
  await prisma.issue.create({
    data: {
      organizationId: org.id,
      unitId: unitA.id,
      severity: 'normal',
      status: 'open',
      title: 'NC aberta',
    },
  });
  await prisma.issue.create({
    data: {
      organizationId: org.id,
      unitId: unitA.id,
      severity: 'critical',
      status: 'in_progress',
      title: 'NC vencida',
      dueAt: new Date('2026-07-01T00:00:00Z'),
    },
  });
});

afterAll(async () => {
  await prisma.issue.deleteMany({ where: { organizationId: org.id } });
  await prisma.answer.deleteMany({ where: { execution: { organizationId: org.id } } });
  await prisma.execution.deleteMany({ where: { organizationId: org.id } });
  await prisma.templateItem.deleteMany({ where: { templateVersionId: versionId } });
  await prisma.template.updateMany({
    where: { organizationId: org.id },
    data: { currentVersionId: null },
  });
  await prisma.templateVersion.deleteMany({ where: { id: versionId } });
  await prisma.template.deleteMany({ where: { organizationId: org.id } });
  await prisma.userUnit.deleteMany({ where: { unitId: { in: [unitA.id, unitB.id] } } });
  await prisma.unit.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

describe('overview (RN-E10)', () => {
  it('calcula conformidade, pontualidade e NCs por unidade', async () => {
    const res = await service.overview(org.id, asAdmin(), FILTERS);
    expect(res.units).toHaveLength(2);

    const a = res.units.find((u) => u.unitId === unitA.id)!;
    expect(a.conformity).toBeCloseTo(0.5, 5); // (1.0 + 0.5 + 0)/3
    expect(a.punctuality).toBeCloseTo(1 / 3, 5); // só a completed conta como no prazo
    expect(a.completed).toBe(1);
    expect(a.completedLate).toBe(1);
    expect(a.missed).toBe(1);
    expect(a.openIssues).toBe(2);
    expect(a.overdueIssues).toBe(1);

    const b = res.units.find((u) => u.unitId === unitB.id)!;
    expect(b.conformity).toBeCloseTo(1.0, 5);
    expect(b.punctuality).toBeCloseTo(1.0, 5);

    // Totais da organização: média sobre as 4 execuções terminais.
    expect(res.totals.conformity).toBeCloseTo(0.625, 5); // (1.0+0.5+0+1.0)/4
    expect(res.totals.missed).toBe(1);
    expect(res.totals.openIssues).toBe(2);
  });
});

describe('rankings — pior primeiro (S06.1)', () => {
  it('ordena unidades por conformidade ascendente', async () => {
    const { data } = await service.rankings(org.id, asAdmin(), FILTERS);
    expect(data[0]!.unitId).toBe(unitA.id); // 0.5 vem antes de 1.0
    expect(data[1]!.unitId).toBe(unitB.id);
  });
});

describe('escopo por papel (RN-A04)', () => {
  it('Gestor só enxerga as unidades a que pertence', async () => {
    const res = await service.overview(org.id, asManager(), FILTERS);
    expect(res.units).toHaveLength(1);
    expect(res.units[0]!.unitId).toBe(unitA.id);

    // Drill-down de unidade fora do acesso do Gestor → null.
    const blocked = await service.unitDetail(org.id, asManager(), unitB.id, FILTERS);
    expect(blocked).toBeNull();
  });
});

describe('drill-down até a execução (S06.1)', () => {
  it('lista as execuções do período com conformidade por execução', async () => {
    const detail = await service.unitDetail(org.id, asAdmin(), unitA.id, FILTERS);
    expect(detail).not.toBeNull();
    expect(detail!.executions).toHaveLength(3);
    expect(detail!.kpis.conformity).toBeCloseTo(0.5, 5);
    // toda execução tem id (link para /registros/:id) e conformidade (ou null p/ perdida).
    expect(detail!.executions.every((e) => typeof e.id === 'string')).toBe(true);
    const perdida = detail!.executions.find((e) => e.status === 'missed')!;
    expect(perdida.conformity).toBeNull();
  });
});
