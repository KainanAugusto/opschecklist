import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { IssuesService } from './issues.service';
import { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Não-conformidades (E05, RN-G) contra o Postgres real de dev: NC automática de
 * item crítico reprovado (RN-G01), ciclo aberta→em_tratamento→resolvida→verificada
 * com quatro-olhos (RN-G06), exigência de foto (RN-G05) e escalonamento de
 * vencidas (RN-G07).
 */

const prisma = new PrismaClient();
const audit = new AuditService(prisma as unknown as PrismaService);
const service = new IssuesService(prisma as unknown as PrismaService, audit);
const tx = prisma as unknown as Parameters<typeof service.createAutoIssues>[0];

const orgId = uuidv7();
const unitId = uuidv7();
const managerId = uuidv7();
const operatorId = uuidv7();
const versionId = uuidv7();
const templateId = uuidv7();
const criticalItemId = uuidv7();
const normalItemId = uuidv7();
const execId = uuidv7();
const criticalAnswerId = uuidv7();
const normalAnswerId = uuidv7();

const future = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

beforeAll(async () => {
  await prisma.organization.create({
    data: { id: orgId, name: 'Teste NC', slug: `nc-${orgId.slice(0, 8)}` },
  });
  await prisma.unit.create({
    data: { id: unitId, organizationId: orgId, name: 'Loja 1', timezone: 'America/Sao_Paulo' },
  });
  await prisma.user.createMany({
    data: [
      { id: managerId, organizationId: orgId, name: 'Gestora', role: 'manager', status: 'active' },
      { id: operatorId, organizationId: orgId, name: 'Operador', role: 'operator', status: 'active' },
    ],
  });
  await prisma.userUnit.create({ data: { userId: operatorId, unitId } });
  await prisma.template.create({ data: { id: templateId, organizationId: orgId, createdBy: managerId } });
  await prisma.templateVersion.create({
    data: { id: versionId, templateId, version: 1, name: 'Abertura', createdBy: managerId },
  });
  await prisma.templateItem.createMany({
    data: [
      {
        id: criticalItemId,
        templateVersionId: versionId,
        position: 0,
        type: 'yes_no',
        label: 'Câmara fria trancada',
        critical: true,
        config: { failOn: 'no' },
      },
      {
        id: normalItemId,
        templateVersionId: versionId,
        position: 1,
        type: 'yes_no',
        label: 'Lixeira trocada',
        critical: false,
        config: { failOn: 'no' },
      },
    ],
  });
  await prisma.execution.create({
    data: {
      id: execId,
      organizationId: orgId,
      unitId,
      templateVersionId: versionId,
      status: 'completed',
      scheduledDate: new Date(),
      windowOpensAt: new Date(),
      windowClosesAt: new Date(),
      expiresAt: new Date(),
      clientUuid: uuidv7(),
    },
  });
  await prisma.answer.createMany({
    data: [
      {
        id: criticalAnswerId,
        executionId: execId,
        templateItemId: criticalItemId,
        value: false,
        result: 'fail', // crítico reprovado → NC automática
        answeredBy: operatorId,
        deviceTime: new Date(),
        origin: 'offline',
      },
      {
        id: normalAnswerId,
        executionId: execId,
        templateItemId: normalItemId,
        value: false,
        result: 'fail', // não-crítico reprovado → NÃO gera NC automática
        answeredBy: operatorId,
        deviceTime: new Date(),
        origin: 'offline',
      },
    ],
  });
});

afterAll(async () => {
  await prisma.issueEvent.deleteMany({ where: { issue: { organizationId: orgId } } });
  await prisma.issue.deleteMany({ where: { organizationId: orgId } });
  await prisma.notification.deleteMany({ where: { user: { organizationId: orgId } } });
  await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
  await prisma.answer.deleteMany({ where: { executionId: execId } });
  await prisma.execution.deleteMany({ where: { id: execId } });
  await prisma.templateItem.deleteMany({ where: { templateVersionId: versionId } });
  await prisma.template.update({ where: { id: templateId }, data: { currentVersionId: null } });
  await prisma.templateVersion.deleteMany({ where: { id: versionId } });
  await prisma.template.deleteMany({ where: { id: templateId } });
  await prisma.userUnit.deleteMany({ where: { userId: operatorId } });
  await prisma.user.deleteMany({ where: { organizationId: orgId } });
  await prisma.unit.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
  await prisma.$disconnect();
});

describe('S05.1 — NC automática por item crítico reprovado (RN-G01/G02)', () => {
  it('abre 1 NC crítica (só o item crítico), vinculada ao item e evidências', async () => {
    const created = await service.createAutoIssues(tx, {
      executionId: execId,
      orgId,
      unitId,
      actorId: operatorId,
    });
    expect(created).toBe(1);

    const issue = await prisma.issue.findFirstOrThrow({ where: { executionId: execId } });
    expect(issue.severity).toBe('critical');
    expect(issue.status).toBe('open');
    expect(issue.answerId).toBe(criticalAnswerId);

    // Gestor notificado (central in-app) — RN-H02.
    const notif = await prisma.notification.count({
      where: { userId: managerId, type: 'issue.created' },
    });
    expect(notif).toBe(1);
  });

  it('não duplica ao rodar de novo (idempotente na reconclusão)', async () => {
    const again = await service.createAutoIssues(tx, {
      executionId: execId,
      orgId,
      unitId,
      actorId: operatorId,
    });
    expect(again).toBe(0);
    const count = await prisma.issue.count({ where: { executionId: execId } });
    expect(count).toBe(1);
  });
});

describe('S05.2 — ciclo atribuir → resolver → verificar (RN-G03/G04/G06)', () => {
  it('atribui responsável+prazo (abre tratamento) e notifica o operador', async () => {
    const issue = await prisma.issue.findFirstOrThrow({ where: { executionId: execId } });
    const updated = await service.assign(orgId, managerId, issue.id, {
      assignedTo: operatorId,
      dueAt: future(),
    });
    expect(updated.status).toBe('in_progress');
    expect(updated.assignedTo).toBe(operatorId);
    const notif = await prisma.notification.count({
      where: { userId: operatorId, type: 'issue.assigned' },
    });
    expect(notif).toBe(1);
  });

  it('resolver NC crítica SEM foto é rejeitado (RN-G05)', async () => {
    const issue = await prisma.issue.findFirstOrThrow({ where: { executionId: execId } });
    await expect(
      service.resolve(orgId, operatorId, issue.id, { note: 'Tranquei', photoS3Keys: [] }),
    ).rejects.toMatchObject({ response: { type: 'photo_required' } });
  });

  it('resolver com foto move para resolvida', async () => {
    const issue = await prisma.issue.findFirstOrThrow({ where: { executionId: execId } });
    const updated = await service.resolve(orgId, operatorId, issue.id, {
      note: 'Tranquei a câmara e avisei o turno',
      photoS3Keys: [`${orgId}/photos/fix.jpg`],
    });
    expect(updated.status).toBe('resolved');
    expect(updated.resolvedBy).toBe(operatorId);
  });

  it('quatro-olhos: quem resolveu não pode verificar (RN-G06)', async () => {
    const issue = await prisma.issue.findFirstOrThrow({ where: { executionId: execId } });
    await expect(service.verify(orgId, operatorId, issue.id)).rejects.toMatchObject({
      response: { type: 'four_eyes' },
    });
  });

  it('outro usuário verifica e fecha a NC', async () => {
    const issue = await prisma.issue.findFirstOrThrow({ where: { executionId: execId } });
    const updated = await service.verify(orgId, managerId, issue.id);
    expect(updated.status).toBe('verified');
    expect(updated.verifiedBy).toBe(managerId);
  });
});

describe('S05.3 — vencidas escalam por notificação (RN-G07)', () => {
  it('NC vencida notifica responsável e gestor uma única vez (idempotente)', async () => {
    const overdue = await prisma.issue.create({
      data: {
        organizationId: orgId,
        unitId,
        severity: 'critical',
        status: 'in_progress',
        title: 'NC atrasada',
        assignedTo: operatorId,
        dueAt: new Date(Date.now() - 60 * 60 * 1000), // 1h no passado
      },
    });

    const n1 = await service.escalateOverdue();
    expect(n1).toBeGreaterThanOrEqual(1);
    const notified = await prisma.notification.count({
      where: { type: 'issue.overdue', payload: { path: ['issueId'], equals: overdue.id } },
    });
    expect(notified).toBe(2); // operador + gestor

    const n2 = await service.escalateOverdue();
    const notifiedAfter = await prisma.notification.count({
      where: { type: 'issue.overdue', payload: { path: ['issueId'], equals: overdue.id } },
    });
    expect(notifiedAfter).toBe(2); // não re-notifica
    expect(n2).toBe(0);
  });
});

describe('list — Operador vê só as suas NCs (RN-G04 fila do operador)', () => {
  it('operador não recebe NCs não atribuídas a ele', async () => {
    await service.open(orgId, managerId, {
      unitId,
      severity: 'normal',
      title: 'NC de outra pessoa',
    });
    const asOperator = await service.list(orgId, { userId: operatorId, role: 'operator' }, {});
    expect(asOperator.every((i) => i.title !== 'NC de outra pessoa')).toBe(true);

    const asManager = await service.list(orgId, { userId: managerId, role: 'manager' }, {});
    expect(asManager.some((i) => i.title === 'NC de outra pessoa')).toBe(true);
  });
});
