import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Organization, type Unit, type User } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { ExecutionsService } from './executions.service';
import { SchedulesService } from '../schedules/schedules.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

const prisma = new PrismaClient();
const auditSvc = new AuditService(prisma as unknown as PrismaService);
const schedulesSvc = new SchedulesService(prisma as unknown as PrismaService, auditSvc);
const execSvc = new ExecutionsService(prisma as unknown as PrismaService, auditSvc);

let org: Organization;
let admin: User;
let unit: Unit;
let scheduleId: string;

const NOW = new Date('2026-07-15T00:00:00Z');

beforeAll(async () => {
  org = await prisma.organization.create({
    data: { name: 'Exec Teste', slug: `exe-${uuidv7().slice(0, 8)}` },
  });
  admin = await prisma.user.create({
    data: { organizationId: org.id, name: 'Admin', role: 'admin', status: 'active' },
  });
  // fuso UTC para tornar hora de parede = UTC nas asserções.
  unit = await prisma.unit.create({
    data: { organizationId: org.id, name: 'Loja', timezone: 'UTC' },
  });
  const template = await prisma.template.create({
    data: { organizationId: org.id, createdBy: admin.id },
  });
  const version = await prisma.templateVersion.create({
    data: { templateId: template.id, version: 1, name: 'Abertura', createdBy: admin.id },
  });
  await prisma.template.update({ where: { id: template.id }, data: { currentVersionId: version.id } });

  const schedule = await schedulesSvc.create(org.id, admin.id, {
    templateId: template.id,
    unitId: unit.id,
    sectorId: null,
    recurrence: {
      type: 'daily',
      occurrences: [{ label: 'Abertura', window: { start: '08:00', end: '09:00' } }],
      pauseDates: [],
    },
    toleranceMinutes: 60,
    assigneeConfig: { anyOperator: true, sectorIds: [], roles: [], userIds: [] },
  });
  scheduleId = schedule.id;
});

afterAll(async () => {
  await prisma.execution.deleteMany({ where: { organizationId: org.id } });
  await prisma.schedule.deleteMany({ where: { organizationId: org.id } });
  await prisma.auditLog.deleteMany({ where: { organizationId: org.id } });
  await prisma.template.updateMany({ where: { organizationId: org.id }, data: { currentVersionId: null } });
  const tpls = await prisma.template.findMany({ where: { organizationId: org.id }, select: { id: true } });
  const ids = tpls.map((t) => t.id);
  await prisma.templateVersion.deleteMany({ where: { templateId: { in: ids } } });
  await prisma.template.deleteMany({ where: { organizationId: org.id } });
  await prisma.unit.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.$disconnect();
});

describe('Materialização (RN-D04) + transições (RN-D05)', () => {
  let exec15Id: string;

  it('materializa 48h à frente e é idempotente (não duplica)', async () => {
    await schedulesSvc.materialize(NOW, 48);
    const execs = await prisma.execution.findMany({
      where: { scheduleId },
      orderBy: { windowOpensAt: 'asc' },
    });
    // janelas 08:00 em 15/07 e 16/07 (17/07 já passa das 48h)
    expect(execs).toHaveLength(2);
    expect(execs.every((e) => e.status === 'scheduled')).toBe(true);
    exec15Id = execs[0]!.id;
    expect(execs[0]!.occurrenceLabel).toBe('Abertura');

    // replay: mesma chamada não cria novas instâncias
    await schedulesSvc.materialize(NOW, 48);
    const count = await prisma.execution.count({ where: { scheduleId } });
    expect(count).toBe(2);
  });

  it('transição scheduled → available na abertura da janela', async () => {
    await execSvc.runTransitions(new Date('2026-07-15T08:30:00Z'));
    const e = await prisma.execution.findUniqueOrThrow({ where: { id: exec15Id } });
    expect(e.status).toBe('available');
  });

  it('available → overdue após a janela, dentro da tolerância', async () => {
    await execSvc.runTransitions(new Date('2026-07-15T09:30:00Z'));
    const e = await prisma.execution.findUniqueOrThrow({ where: { id: exec15Id } });
    expect(e.status).toBe('overdue');
  });

  it('overdue → missed após a tolerância', async () => {
    await execSvc.runTransitions(new Date('2026-07-15T10:30:00Z'));
    const e = await prisma.execution.findUniqueOrThrow({ where: { id: exec15Id } });
    expect(e.status).toBe('missed');
  });
});

describe('Detalhe da execução (S04.4/S06.2)', () => {
  it('retorna itens ordenados + respostas; isolado por organização', async () => {
    const version = await prisma.templateVersion.findFirstOrThrow({
      where: { template: { organizationId: org.id } },
    });
    const item = await prisma.templateItem.create({
      data: { templateVersionId: version.id, position: 0, type: 'yes_no', label: 'Item A', config: { failOn: 'no' } },
    });
    const exec = await prisma.execution.create({
      data: {
        organizationId: org.id,
        unitId: unit.id,
        templateVersionId: version.id,
        status: 'in_progress',
        assignedUserId: admin.id,
        scheduledDate: new Date('2026-07-15'),
        windowOpensAt: new Date('2026-07-15T08:00:00Z'),
        windowClosesAt: new Date('2026-07-15T09:00:00Z'),
        expiresAt: new Date('2026-07-15T10:00:00Z'),
        clientUuid: uuidv7(),
      },
    });
    await prisma.answer.create({
      data: {
        executionId: exec.id,
        templateItemId: item.id,
        value: true,
        result: 'pass',
        answeredBy: admin.id,
        deviceTime: new Date('2026-07-15T08:30:00Z'),
      },
    });

    const detail = await execSvc.getDetail(org.id, exec.id);
    expect(detail).not.toBeNull();
    expect(detail!.templateVersion.items).toHaveLength(1);
    expect(detail!.templateVersion.items[0]!.label).toBe('Item A');
    expect(detail!.answers).toHaveLength(1);
    expect(detail!.answers[0]!.result).toBe('pass');

    // Cross-tenant: outra organização não enxerga a execução (NFR-05).
    const other = await execSvc.getDetail(uuidv7(), exec.id);
    expect(other).toBeNull();
  });
});

describe('Execução avulsa (RN-D07, S04.5)', () => {
  it('exige template publicado na unidade; nasce available e avulsa', async () => {
    const tpl = await prisma.template.findFirstOrThrow({ where: { organizationId: org.id } });

    // Sem publicação na unidade → rejeita (RN-D07).
    const none = await execSvc.createAdhoc(org.id, { templateId: tpl.id, unitId: unit.id });
    expect('error' in none && none.error).toBe('not_published');

    // Publica e tenta de novo.
    await prisma.templatePublication.create({ data: { templateId: tpl.id, unitId: unit.id } });
    const ok = await execSvc.createAdhoc(org.id, { templateId: tpl.id, unitId: unit.id });
    if ('error' in ok) throw new Error(`não esperava erro: ${ok.error}`);
    expect(ok.execution.isAdhoc).toBe(true);
    expect(ok.execution.status).toBe('available');
    expect(ok.execution.scheduleId).toBeNull();
  });
});

describe('Retificação de registro imutável (RN-E05, S06.2)', () => {
  it('anexa anotação datada/assinada e registra na auditoria', async () => {
    const version = await prisma.templateVersion.findFirstOrThrow({
      where: { template: { organizationId: org.id } },
    });
    const exec = await prisma.execution.create({
      data: {
        organizationId: org.id,
        unitId: unit.id,
        templateVersionId: version.id,
        status: 'completed',
        scheduledDate: new Date('2026-07-15'),
        windowOpensAt: new Date('2026-07-15T08:00:00Z'),
        windowClosesAt: new Date('2026-07-15T09:00:00Z'),
        expiresAt: new Date('2026-07-15T10:00:00Z'),
        clientUuid: uuidv7(),
      },
    });

    const res = await execSvc.addRectification(org.id, exec.id, admin.id, 'Temperatura relida: 4°C.');
    if ('error' in res) throw new Error('não esperava erro');
    expect(res.rectification.author.name).toBe('Admin');

    const detail = await execSvc.getDetail(org.id, exec.id);
    expect(detail!.rectifications).toHaveLength(1);

    const audit = await prisma.auditLog.findMany({
      where: { organizationId: org.id, action: 'execution.rectified', entityId: exec.id },
    });
    expect(audit).toHaveLength(1);

    // Execução inexistente → erro tratado (não estoura).
    const missing = await execSvc.addRectification(org.id, uuidv7(), admin.id, 'x');
    expect('error' in missing && missing.error).toBe('not_found');
  });
});
