import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { SyncService, type MutationResult } from './sync.service';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { SyncMutation } from '@opsck/shared';

/**
 * Gate do Sprint 0 (doc 08): cenários 1 e 3 do protocolo de sync (doc 05 §6),
 * contra o Postgres real de dev. Se este teste não passar, a decisão ADR-1 é
 * revisada AQUI, não no Sprint 6.
 */

const prisma = new PrismaClient();
const service = new SyncService(prisma as unknown as PrismaService);

// IDs gerados (UUID v7 — payloads de sync exigem uuid válido).
const orgId = uuidv7();
const unitId = uuidv7();
const userAId = uuidv7();
const userBId = uuidv7();
const templateId = uuidv7();
const versionId = uuidv7();
const itemId = uuidv7();
const execAId = uuidv7();
const execBId = uuidv7();
const execCId = uuidv7(); // execução atrasada (overdue) para a fila S04.1

const now = Date.now();
const past = new Date(now - 60 * 60 * 1000);
const future = new Date(now + 4 * 60 * 60 * 1000);
const future2 = new Date(now + 8 * 60 * 60 * 1000);

beforeAll(async () => {
  await prisma.organization.create({
    data: { id: orgId, name: 'Teste Sync', slug: `sync-spike-${orgId.slice(0, 8)}` },
  });
  await prisma.unit.create({
    data: { id: unitId, organizationId: orgId, name: 'Loja 1', timezone: 'America/Sao_Paulo' },
  });
  await prisma.user.createMany({
    data: [
      { id: userAId, organizationId: orgId, name: 'Operador A', role: 'operator', status: 'active' },
      { id: userBId, organizationId: orgId, name: 'Operador B', role: 'operator', status: 'active' },
    ],
  });
  await prisma.template.create({
    data: { id: templateId, organizationId: orgId, createdBy: userAId },
  });
  await prisma.templateVersion.create({
    data: {
      id: versionId,
      templateId,
      version: 1,
      name: 'Abertura',
      createdBy: userAId,
    },
  });
  await prisma.templateItem.create({
    data: {
      id: itemId,
      templateVersionId: versionId,
      position: 0,
      type: 'yes_no',
      label: 'Bancadas higienizadas',
      critical: true,
      config: { failOn: 'no' },
    },
  });
  await prisma.template.update({
    where: { id: templateId },
    data: { currentVersionId: versionId },
  });
  await prisma.execution.createMany({
    data: [execAId, execBId].map((id) => ({
      id,
      organizationId: orgId,
      unitId,
      templateVersionId: versionId,
      status: 'available',
      scheduledDate: new Date(),
      windowOpensAt: past,
      windowClosesAt: future,
      expiresAt: future2,
      clientUuid: uuidv7(),
    })),
  });
  // execC: janela já fechou (windowClosesAt no passado) mas ainda dentro da
  // tolerância (expiresAt no futuro) → status overdue, ainda claimável.
  await prisma.execution.create({
    data: {
      id: execCId,
      organizationId: orgId,
      unitId,
      templateVersionId: versionId,
      status: 'overdue',
      scheduledDate: new Date(),
      windowOpensAt: past,
      windowClosesAt: past,
      expiresAt: future2,
      clientUuid: uuidv7(),
    },
  });
});

afterAll(async () => {
  await prisma.answer.deleteMany({ where: { executionId: { in: [execAId, execBId, execCId] } } });
  await prisma.syncMutation.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
  await prisma.execution.deleteMany({ where: { id: { in: [execAId, execBId, execCId] } } });
  await prisma.template.update({ where: { id: templateId }, data: { currentVersionId: null } });
  await prisma.templateItem.deleteMany({ where: { templateVersionId: versionId } });
  await prisma.templateVersion.deleteMany({ where: { id: versionId } });
  await prisma.template.deleteMany({ where: { id: templateId } });
  await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
  await prisma.unit.deleteMany({ where: { id: unitId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
  await prisma.$disconnect();
});

function byUuid(results: MutationResult[], uuid: string): MutationResult {
  const r = results.find((x) => x.client_uuid === uuid);
  if (!r) throw new Error(`resultado ausente para ${uuid}`);
  return r;
}

describe('Cenário 3 — replay idempotente de mutação (doc 05 §6)', () => {
  const iso = new Date().toISOString();
  const claimUuid = uuidv7();
  const answerUuid = uuidv7();
  const completeUuid = uuidv7();

  const batch: SyncMutation[] = [
    { client_uuid: claimUuid, kind: 'execution.claim', payload: { execution_id: execAId }, device_time: iso },
    {
      client_uuid: answerUuid,
      kind: 'execution.answer',
      payload: { execution_id: execAId, item_id: itemId, value: true },
      device_time: iso,
    },
    {
      client_uuid: completeUuid,
      kind: 'execution.complete',
      payload: { execution_id: execAId, signature_key: 'sig/execA.png' },
      device_time: iso,
    },
  ];

  it('primeira aplicação: tudo applied, execução concluída, 1 resposta', async () => {
    const results = await service.applyBatch(userAId, batch);
    expect(byUuid(results, claimUuid).status).toBe('applied');
    expect(byUuid(results, answerUuid).status).toBe('applied');
    expect(byUuid(results, completeUuid).status).toBe('applied');

    const exec = await prisma.execution.findUniqueOrThrow({ where: { id: execAId } });
    expect(exec.status).toBe('completed');
    expect(exec.completedBy).toBe(userAId);

    const answers = await prisma.answer.count({ where: { executionId: execAId } });
    expect(answers).toBe(1);
  });

  it('replay do mesmo lote: tudo replayed, sem duplicar efeito', async () => {
    const results = await service.applyBatch(userAId, batch);
    expect(byUuid(results, claimUuid).status).toBe('replayed');
    expect(byUuid(results, answerUuid).status).toBe('replayed');
    expect(byUuid(results, completeUuid).status).toBe('replayed');

    // Nada foi reaplicado: ainda 1 resposta, execução ainda completed.
    const answers = await prisma.answer.count({ where: { executionId: execAId } });
    expect(answers).toBe(1);
    const exec = await prisma.execution.findUniqueOrThrow({ where: { id: execAId } });
    expect(exec.status).toBe('completed');
  });
});

describe('Cenário 1 — claim concorrente na mesma execução (doc 05 §6)', () => {
  const iso = new Date().toISOString();
  const claimA = uuidv7();
  const claimB = uuidv7();

  it('vence o primeiro; o segundo recebe execution_already_claimed', async () => {
    const rA = await service.applyBatch(userAId, [
      { client_uuid: claimA, kind: 'execution.claim', payload: { execution_id: execBId }, device_time: iso },
    ]);
    expect(byUuid(rA, claimA).status).toBe('applied');

    const rB = await service.applyBatch(userBId, [
      { client_uuid: claimB, kind: 'execution.claim', payload: { execution_id: execBId }, device_time: iso },
    ]);
    const b = byUuid(rB, claimB);
    expect(b.status).toBe('rejected');
    expect(b.code).toBe('execution_already_claimed');

    const exec = await prisma.execution.findUniqueOrThrow({ where: { id: execBId } });
    expect(exec.assignedUserId).toBe(userAId);
    expect(exec.status).toBe('in_progress');
  });

  it('replay da rejeição do segundo devolve o mesmo resultado (rejected)', async () => {
    const rB2 = await service.applyBatch(userBId, [
      { client_uuid: claimB, kind: 'execution.claim', payload: { execution_id: execBId }, device_time: iso },
    ]);
    const b = byUuid(rB2, claimB);
    expect(b.status).toBe('replayed');
    expect(b.code).toBe('execution_already_claimed');
  });
});

describe('Fila (S04.1) — assumir execução atrasada dentro da tolerância', () => {
  it('claim de overdue é aceito e vira in_progress (RN-E01 + RN-D05)', async () => {
    const claimC = uuidv7();
    const r = await service.applyBatch(userAId, [
      {
        client_uuid: claimC,
        kind: 'execution.claim',
        payload: { execution_id: execCId },
        device_time: new Date().toISOString(),
      },
    ]);
    expect(byUuid(r, claimC).status).toBe('applied');

    const exec = await prisma.execution.findUniqueOrThrow({ where: { id: execCId } });
    expect(exec.status).toBe('in_progress');
    expect(exec.assignedUserId).toBe(userAId);
  });
});
