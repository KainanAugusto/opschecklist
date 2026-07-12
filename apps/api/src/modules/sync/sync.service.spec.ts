import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { SyncService, type MutationResult } from './sync.service';
import { AuditService } from '../audit/audit.service';
import { IssuesService } from '../issues/issues.service';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { SyncMutation } from '@opsck/shared';

/**
 * Gate do Sprint 0 (doc 08): os 5 cenários de conflito do protocolo de sync
 * (doc 05 §6), contra o Postgres real de dev. Se este teste não passar, a
 * decisão ADR-1 é revisada AQUI, não no Sprint 6.
 */

const prisma = new PrismaClient();
const audit = new AuditService(prisma as unknown as PrismaService);
const issues = new IssuesService(prisma as unknown as PrismaService, audit);
const service = new SyncService(prisma as unknown as PrismaService, audit, issues);

// IDs gerados (UUID v7 — payloads de sync exigem uuid válido).
const orgId = uuidv7();
const unitId = uuidv7();
const userAId = uuidv7();
const userBId = uuidv7();
const templateId = uuidv7();
const versionId = uuidv7();
const itemId = uuidv7();
const naItemId = uuidv7(); // item número com allowNa (RN-C07)
const photoItemId = uuidv7(); // item de foto (RN-E09)
const lwwItemId = uuidv7(); // item para conflito last-write-wins (cenário 2)
const execAId = uuidv7();
const execBId = uuidv7();
const execCId = uuidv7(); // execução atrasada (overdue) para a fila S04.1
const execDId = uuidv7(); // execução para N/A + foto + LWW
const execEId = uuidv7(); // expirada; trabalho DENTRO da janela (cenário 4 aceita)
const execFId = uuidv7(); // expirada; trabalho FORA da janela (cenário 4 rejeita)
const execGId = uuidv7(); // dois operadores concluem: 2ª vira duplicata (cenário 1)

const now = Date.now();
const past = new Date(now - 60 * 60 * 1000);
const future = new Date(now + 4 * 60 * 60 * 1000);
const future2 = new Date(now + 8 * 60 * 60 * 1000);
const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000);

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
  await prisma.templateItem.createMany({
    data: [
      {
        id: itemId,
        templateVersionId: versionId,
        position: 0,
        type: 'yes_no',
        label: 'Bancadas higienizadas',
        critical: true,
        config: { failOn: 'no' },
      },
      {
        id: naItemId,
        templateVersionId: versionId,
        position: 1,
        type: 'number',
        label: 'Temperatura do freezer',
        critical: false,
        config: { min: -18, max: -14, allowNa: true },
      },
      {
        id: photoItemId,
        templateVersionId: versionId,
        position: 2,
        type: 'photo',
        label: 'Foto da bancada',
        critical: false,
        config: {},
      },
      {
        id: lwwItemId,
        templateVersionId: versionId,
        position: 3,
        type: 'yes_no',
        label: 'Piso lavado',
        critical: false,
        config: { failOn: 'no' },
      },
    ],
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
  // execD: em andamento com userA, para exercitar N/A, foto e LWW.
  await prisma.execution.create({
    data: {
      id: execDId,
      organizationId: orgId,
      unitId,
      templateVersionId: versionId,
      status: 'in_progress',
      assignedUserId: userAId,
      scheduledDate: new Date(),
      windowOpensAt: past,
      windowClosesAt: future,
      expiresAt: future2,
      clientUuid: uuidv7(),
    },
  });
  // execE/execF: janela e tolerância já no passado → o job as marcou `missed`.
  // Servem ao cenário 4 (operador offline conclui após a expiração do servidor).
  await prisma.execution.createMany({
    data: [execEId, execFId].map((id) => ({
      id,
      organizationId: orgId,
      unitId,
      templateVersionId: versionId,
      status: 'missed' as const,
      assignedUserId: userAId,
      scheduledDate: new Date(),
      windowOpensAt: hoursAgo(6),
      windowClosesAt: hoursAgo(4),
      expiresAt: hoursAgo(2),
      clientUuid: uuidv7(),
    })),
  });
  // execG: em andamento, janela aberta — para o conflito de conclusão (cenário 1).
  await prisma.execution.create({
    data: {
      id: execGId,
      organizationId: orgId,
      unitId,
      templateVersionId: versionId,
      status: 'in_progress',
      assignedUserId: userAId,
      scheduledDate: new Date(),
      windowOpensAt: past,
      windowClosesAt: future,
      expiresAt: future2,
      clientUuid: uuidv7(),
    },
  });
  // execE: trabalho capturado DENTRO da janela (device_time). execF: FORA dela.
  await prisma.answer.createMany({
    data: [
      {
        executionId: execEId,
        templateItemId: itemId,
        value: true,
        result: 'pass',
        answeredBy: userAId,
        deviceTime: hoursAgo(5), // dentro de [6h, 4h] atrás
        origin: 'offline',
      },
      {
        executionId: execFId,
        templateItemId: itemId,
        value: true,
        result: 'pass',
        answeredBy: userAId,
        deviceTime: hoursAgo(3), // depois do fechamento da janela (4h atrás)
        origin: 'offline',
      },
    ],
  });
});

afterAll(async () => {
  const execIds = [execAId, execBId, execCId, execDId, execEId, execFId, execGId];
  await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
  await prisma.issueEvent.deleteMany({ where: { issue: { organizationId: orgId } } });
  await prisma.issue.deleteMany({ where: { organizationId: orgId } });
  await prisma.notification.deleteMany({ where: { user: { organizationId: orgId } } });
  await prisma.photo.deleteMany({ where: { answer: { executionId: { in: execIds } } } });
  await prisma.answer.deleteMany({ where: { executionId: { in: execIds } } });
  await prisma.syncMutation.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
  // Duplicatas (cenário 1) apontam para as originais — apagar antes.
  await prisma.execution.deleteMany({ where: { duplicateOfId: { in: execIds } } });
  await prisma.execution.deleteMany({ where: { id: { in: execIds } } });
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

describe('N/A no servidor (RN-C07)', () => {
  const iso = new Date().toISOString();

  it('valor nulo em item com allowNa grava result "na" (não reprova)', async () => {
    const uuid = uuidv7();
    const r = await service.applyBatch(userAId, [
      {
        client_uuid: uuid,
        kind: 'execution.answer',
        payload: { execution_id: execDId, item_id: naItemId, value: null },
        device_time: iso,
      },
    ]);
    expect(byUuid(r, uuid).status).toBe('applied');

    const answer = await prisma.answer.findUniqueOrThrow({
      where: { executionId_templateItemId: { executionId: execDId, templateItemId: naItemId } },
    });
    expect(answer.result).toBe('na');
    expect(answer.value).toBeNull();
  });

  it('valor concreto no mesmo item recalcula conformidade (RN-C04)', async () => {
    const uuid = uuidv7();
    const r = await service.applyBatch(userAId, [
      {
        client_uuid: uuid,
        kind: 'execution.answer',
        payload: { execution_id: execDId, item_id: naItemId, value: -25 }, // fora da faixa
        device_time: iso,
      },
    ]);
    expect(byUuid(r, uuid).status).toBe('applied');
    const answer = await prisma.answer.findUniqueOrThrow({
      where: { executionId_templateItemId: { executionId: execDId, templateItemId: naItemId } },
    });
    expect(answer.result).toBe('fail');
  });

  it('valor nulo em item SEM allowNa é rejeitado com na_not_allowed', async () => {
    const uuid = uuidv7();
    const r = await service.applyBatch(userAId, [
      {
        client_uuid: uuid,
        kind: 'execution.answer',
        payload: { execution_id: execDId, item_id: itemId, value: null }, // yes_no sem allowNa
        device_time: iso,
      },
    ]);
    const res = byUuid(r, uuid);
    expect(res.status).toBe('rejected');
    expect(res.code).toBe('na_not_allowed');
  });
});

describe('Cenário 5 — foto anexada por mutação idempotente (RN-E09, doc 05 §6)', () => {
  const iso = new Date().toISOString();
  const photoUuid = uuidv7();
  const photo = {
    execution_id: execDId,
    item_id: photoItemId,
    s3_key: `${orgId}/photos/abc.jpg`,
    content_hash: 'a'.repeat(64),
    width: 1280,
    height: 960,
    bytes: 240_000,
  };

  it('primeira aplicação cria Answer do item de foto + 1 Photo', async () => {
    const r = await service.applyBatch(userAId, [
      { client_uuid: photoUuid, kind: 'execution.photo', payload: photo, device_time: iso },
    ]);
    expect(byUuid(r, photoUuid).status).toBe('applied');

    const answer = await prisma.answer.findUniqueOrThrow({
      where: { executionId_templateItemId: { executionId: execDId, templateItemId: photoItemId } },
      include: { photos: true },
    });
    expect(answer.result).toBe('pass');
    expect(answer.photos).toHaveLength(1);
    expect(answer.photos[0]?.uploadedAt).not.toBeNull();
  });

  it('replay do mesmo blob não duplica a Photo (cenário 5)', async () => {
    const r = await service.applyBatch(userAId, [
      { client_uuid: photoUuid, kind: 'execution.photo', payload: photo, device_time: iso },
    ]);
    expect(byUuid(r, photoUuid).status).toBe('replayed');

    const count = await prisma.photo.count({
      where: { answer: { executionId: execDId, templateItemId: photoItemId } },
    });
    expect(count).toBe(1);
  });

  it('foto em item que não é de foto é rejeitada', async () => {
    const uuid = uuidv7();
    const r = await service.applyBatch(userAId, [
      {
        client_uuid: uuid,
        kind: 'execution.photo',
        payload: { ...photo, item_id: itemId },
        device_time: iso,
      },
    ]);
    const res = byUuid(r, uuid);
    expect(res.status).toBe('rejected');
    expect(res.code).toBe('item_not_photo');
  });
});

describe('Cenário 2 — mesmo item em dois dispositivos: LWW por device_time (RN-E08)', () => {
  it('a resposta com maior device_time prevalece; as perdedoras ficam na trilha', async () => {
    const at = (min: number) => new Date(now - min * 60 * 1000).toISOString();
    const answer = (value: boolean, deviceTime: string): SyncMutation => ({
      client_uuid: uuidv7(),
      kind: 'execution.answer',
      payload: { execution_id: execDId, item_id: lwwItemId, value },
      device_time: deviceTime,
    });

    // T1 (mais antiga) grava "não" → fail.
    await service.applyBatch(userAId, [answer(false, at(20))]);
    // T2 (mais nova) grava "sim" → sobrescreve para pass.
    await service.applyBatch(userAId, [answer(true, at(10))]);
    // T3 chega DEPOIS mas é mais ANTIGA → não sobrescreve (a atual, "sim", vence).
    const stale = answer(false, at(30));
    const r = await service.applyBatch(userAId, [stale]);
    const staleRes = byUuid(r, stale.client_uuid);
    expect(staleRes.status).toBe('applied');
    expect((staleRes.entity as { superseded?: boolean }).superseded).toBe(true);

    // Canônico = a resposta de maior device_time ("sim" → pass).
    const canonical = await prisma.answer.findUniqueOrThrow({
      where: { executionId_templateItemId: { executionId: execDId, templateItemId: lwwItemId } },
    });
    expect(canonical.value).toBe(true);
    expect(canonical.result).toBe('pass');

    // Nada se perde: as versões substituídas ficaram na trilha de auditoria.
    const trail = await prisma.auditLog.count({
      where: { organizationId: orgId, action: 'answer.superseded', entityId: canonical.id },
    });
    expect(trail).toBeGreaterThanOrEqual(2);
  });
});

describe('Cenário 1 — dois operadores concluíram: 2ª vira duplicata (RN-E08)', () => {
  it('a 1ª conclusão vence; a 2ª é preservada como execucao_duplicada anexada', async () => {
    const iso = new Date().toISOString();
    // userA conclui primeiro (hora de servidor) → principal.
    const rA = await service.applyBatch(userAId, [
      {
        client_uuid: uuidv7(),
        kind: 'execution.complete',
        payload: { execution_id: execGId, signature_key: `${orgId}/signatures/g-a.png` },
        device_time: iso,
      },
    ]);
    expect(rA[0]!.status).toBe('applied');
    expect((rA[0]!.entity as { status: string }).status).toBe('completed');

    // userB também concluiu offline a MESMA execução → 2ª conclusão vira duplicata.
    const rB = await service.applyBatch(userBId, [
      {
        client_uuid: uuidv7(),
        kind: 'execution.complete',
        payload: { execution_id: execGId, signature_key: `${orgId}/signatures/g-b.png` },
        device_time: iso,
      },
    ]);
    const b = rB[0]!;
    expect(b.status).toBe('applied');
    const entity = b.entity as { execution_id: string; duplicate_of: string; status: string };
    expect(entity.status).toBe('execucao_duplicada');
    expect(entity.duplicate_of).toBe(execGId);

    // A principal continua intacta (concluída por A).
    const original = await prisma.execution.findUniqueOrThrow({ where: { id: execGId } });
    expect(original.status).toBe('completed');
    expect(original.completedBy).toBe(userAId);
    expect(original.duplicateOfId).toBeNull();

    // A duplicata é uma execução própria, anexada à principal e concluída por B.
    const duplicate = await prisma.execution.findUniqueOrThrow({ where: { id: entity.execution_id } });
    expect(duplicate.duplicateOfId).toBe(execGId);
    expect(duplicate.completedBy).toBe(userBId);
    expect(duplicate.scheduleId).toBeNull();

    // Gestor notificado (por ora via trilha de auditoria) — RN-E08.
    const notified = await prisma.auditLog.count({
      where: { organizationId: orgId, action: 'execution.duplicate_completion', entityId: execGId },
    });
    expect(notified).toBe(1);
  });

  it('replay da 2ª conclusão não cria outra duplicata (idempotência)', async () => {
    const dupUuid = uuidv7();
    const mut = {
      client_uuid: dupUuid,
      kind: 'execution.complete' as const,
      payload: { execution_id: execGId, signature_key: `${orgId}/signatures/g-b2.png` },
      device_time: new Date().toISOString(),
    };
    await service.applyBatch(userBId, [mut]);
    const before = await prisma.execution.count({ where: { duplicateOfId: execGId } });
    const replay = await service.applyBatch(userBId, [mut]);
    expect(replay[0]!.status).toBe('replayed');
    const after = await prisma.execution.count({ where: { duplicateOfId: execGId } });
    expect(after).toBe(before);
  });
});

describe('Cenário 4 — expirou offline (RN-E06 sync_tardio, doc 05 §6)', () => {
  it('trabalho DENTRO da janela conclui como concluída com flag sync_tardio', async () => {
    const r = await service.applyBatch(userAId, [
      {
        client_uuid: uuidv7(),
        kind: 'execution.complete',
        payload: { execution_id: execEId, signature_key: `${orgId}/signatures/e.png` },
        device_time: hoursAgo(4.5).toISOString(), // dentro da janela [6h,4h] atrás
      },
    ]);
    expect(r[0]!.status).toBe('applied');
    expect((r[0]!.entity as { status: string }).status).toBe('completed');

    const exec = await prisma.execution.findUniqueOrThrow({ where: { id: execEId } });
    expect(exec.status).toBe('completed');
    expect(exec.lateSync).toBe(true); // sync_tardio visível para auditoria de fraude
  });

  it('trabalho FORA da janela é rejeitado (window_expired) e as respostas ficam preservadas', async () => {
    const r = await service.applyBatch(userAId, [
      {
        client_uuid: uuidv7(),
        kind: 'execution.complete',
        payload: { execution_id: execFId, signature_key: `${orgId}/signatures/f.png` },
        device_time: hoursAgo(2.5).toISOString(), // depois do fechamento da janela
      },
    ]);
    expect(r[0]!.status).toBe('rejected');
    expect(r[0]!.code).toBe('window_expired');

    const exec = await prisma.execution.findUniqueOrThrow({ where: { id: execFId } });
    expect(exec.status).toBe('missed'); // não foi concluída
    const answers = await prisma.answer.count({ where: { executionId: execFId } });
    expect(answers).toBe(1); // respostas preservadas como anotação
  });
});
