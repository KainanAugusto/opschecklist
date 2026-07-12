import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import {
  answerPayload,
  claimPayload,
  completePayload,
  NaNotAllowedError,
  photoPayload,
  releasePayload,
  resolveAnswerResult,
  signPayload,
  type ItemType,
  type SyncMutation,
} from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { IssuesService } from '../issues/issues.service';

/** Resultado por mutação (doc 06 §3). */
export interface MutationResult {
  client_uuid: string;
  status: 'applied' | 'replayed' | 'rejected';
  code?: string;
  entity?: unknown;
}

/** Resultado interno de um handler, antes de anexar o client_uuid. */
type Outcome = Omit<MutationResult, 'client_uuid'>;

/**
 * Protocolo de sincronização offline — a peça crítica (doc 05 §6).
 *
 * Garantias:
 *  - Idempotência total: replay do mesmo `client_uuid` devolve o resultado
 *    original sem reaplicar (cenário 3). O ledger `sync_mutations` + o side-effect
 *    são gravados na MESMA transação, então nunca há efeito sem registro.
 *  - Claim concorrente resolvido por UPDATE condicional atômico (cenário 1):
 *    vence o primeiro a sincronizar; os demais recebem `execution_already_claimed`.
 *  - Falha de uma mutação não interrompe o lote (doc 06 §3): cada uma é isolada.
 */
@Injectable()
export class SyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly issues: IssuesService,
  ) {}

  async applyBatch(userId: string, mutations: SyncMutation[]): Promise<MutationResult[]> {
    const results: MutationResult[] = [];
    for (const mutation of mutations) {
      results.push(await this.applyOne(userId, mutation));
    }
    return results;
  }

  private async applyOne(userId: string, m: SyncMutation): Promise<MutationResult> {
    // Cenário 3 — replay: se já processamos este client_uuid, devolve o original.
    const existing = await this.prisma.syncMutation.findUnique({
      where: { clientUuid: m.client_uuid },
    });
    if (existing) {
      // Devolve o resultado ORIGINAL, mas marca status 'replayed' (doc 06 §3):
      // o código/entidade da decisão original são preservados.
      const stored = existing.result as Outcome;
      return { client_uuid: m.client_uuid, status: 'replayed', code: stored.code, entity: stored.entity };
    }

    try {
      const outcome = await this.prisma.$transaction(async (tx) => {
        const o = await this.dispatch(tx, userId, m);
        // Ledger + side-effect atômicos: replay futuro devolve exatamente isto.
        await tx.syncMutation.create({
          data: {
            clientUuid: m.client_uuid,
            userId,
            kind: m.kind,
            result: o as unknown as Prisma.InputJsonValue,
          },
        });
        return o;
      });
      return { client_uuid: m.client_uuid, ...outcome };
    } catch (err) {
      // Corrida de replay (dois flushes simultâneos do mesmo client_uuid):
      // o segundo bate no unique do ledger — resolve como replay.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const again = await this.prisma.syncMutation.findUnique({
          where: { clientUuid: m.client_uuid },
        });
        if (again) {
          const stored = again.result as Outcome;
          return { client_uuid: m.client_uuid, status: 'replayed', code: stored.code, entity: stored.entity };
        }
      }
      if (err instanceof ZodError) {
        return { client_uuid: m.client_uuid, status: 'rejected', code: 'invalid_payload' };
      }
      return { client_uuid: m.client_uuid, status: 'rejected', code: 'internal_error' };
    }
  }

  private async dispatch(
    tx: Prisma.TransactionClient,
    userId: string,
    m: SyncMutation,
  ): Promise<Outcome> {
    switch (m.kind) {
      case 'execution.claim':
        return this.handleClaim(tx, userId, claimPayload.parse(m.payload));
      case 'execution.release':
        return this.handleRelease(tx, userId, releasePayload.parse(m.payload));
      case 'execution.answer':
        return this.handleAnswer(tx, userId, answerPayload.parse(m.payload), m.device_time);
      case 'execution.complete':
        return this.handleComplete(tx, userId, completePayload.parse(m.payload), m.device_time);
      case 'execution.sign':
        return this.handleSign(tx, userId, signPayload.parse(m.payload));
      case 'execution.photo':
        return this.handlePhoto(tx, userId, photoPayload.parse(m.payload), m.device_time);
    }
  }

  /** Cenário 1 — claim concorrente: UPDATE condicional é a barreira atômica. */
  private async handleClaim(
    tx: Prisma.TransactionClient,
    userId: string,
    p: { execution_id: string },
  ): Promise<Outcome> {
    // Assumir vale para disponível E atrasada (janela fechou mas ainda dentro da
    // tolerância, executável — RN-E01 + RN-D05). `overdue` também é claimável.
    const updated = await tx.execution.updateMany({
      where: { id: p.execution_id, assignedUserId: null, status: { in: ['available', 'overdue'] } },
      data: { assignedUserId: userId, status: 'in_progress', startedAt: new Date() },
    });
    if (updated.count === 1) {
      return { status: 'applied', entity: { execution_id: p.execution_id, status: 'in_progress' } };
    }
    const exec = await tx.execution.findUnique({
      where: { id: p.execution_id },
      select: { assignedUserId: true, status: true },
    });
    if (!exec) return { status: 'rejected', code: 'execution_not_found' };
    if (exec.assignedUserId === userId) {
      // Mesmo operador reenviando: idempotente.
      return { status: 'applied', entity: { execution_id: p.execution_id, status: exec.status } };
    }
    return {
      status: 'rejected',
      code: 'execution_already_claimed',
      entity: { assigned_user_id: exec.assignedUserId },
    };
  }

  private async handleRelease(
    tx: Prisma.TransactionClient,
    userId: string,
    p: { execution_id: string },
  ): Promise<Outcome> {
    // Liberar cobre em_andamento E atrasada-em-andamento (o job de transições
    // pode ter remarcado a execução assumida como `overdue` — RN-D05).
    const updated = await tx.execution.updateMany({
      where: {
        id: p.execution_id,
        assignedUserId: userId,
        status: { in: ['in_progress', 'overdue'] },
      },
      data: { assignedUserId: null, status: 'available', startedAt: null },
    });
    return updated.count === 1
      ? { status: 'applied', entity: { execution_id: p.execution_id, status: 'available' } }
      : { status: 'rejected', code: 'not_claimer' };
  }

  private async handleAnswer(
    tx: Prisma.TransactionClient,
    userId: string,
    p: { execution_id: string; item_id: string; value?: unknown; result?: 'pass' | 'fail' | 'na'; note?: string | null },
    deviceTime: string,
  ): Promise<Outcome> {
    const item = await tx.templateItem.findUnique({
      where: { id: p.item_id },
      select: { type: true, config: true },
    });
    if (!item) return { status: 'rejected', code: 'item_not_found' };

    // A hora de servidor é a autoritativa; o result é recalculado no servidor (RN-C04/E06).
    // N/A (RN-C07): valor ausente vira `na` só se o item permitir; senão rejeita.
    let result;
    try {
      result = resolveAnswerResult(item.type as ItemType, item.config, p.value);
    } catch (err) {
      if (err instanceof NaNotAllowedError) return { status: 'rejected', code: 'na_not_allowed' };
      throw err; // ZodError (payload inválido) é tratado em applyOne.
    }
    // Coluna `value` é JSON NOT NULL: N/A grava JSON `null` explícito (Prisma.JsonNull).
    const value = p.value == null ? Prisma.JsonNull : (p.value as Prisma.InputJsonValue);
    const incomingDeviceTime = new Date(deviceTime);

    // Cenário 2 (RN-E08) — mesmo item respondido em dois dispositivos: last-write-wins
    // por device_time; ambas as versões ficam na trilha de auditoria (nada se perde).
    const existing = await tx.answer.findUnique({
      where: {
        executionId_templateItemId: { executionId: p.execution_id, templateItemId: p.item_id },
      },
      select: { id: true, deviceTime: true, value: true, result: true, answeredBy: true },
    });

    if (existing) {
      const orgId = await this.orgOf(tx, p.execution_id);
      if (incomingDeviceTime < existing.deviceTime) {
        // Chegou uma resposta mais ANTIGA depois de uma mais nova: a atual prevalece.
        // A versão perdedora (esta) é preservada na trilha — RN-E08 "nada se perde".
        if (orgId) {
          await this.audit.record(
            {
              orgId,
              actorId: userId,
              action: 'answer.superseded',
              entityType: 'answer',
              entityId: existing.id,
              diff: {
                reason: 'stale_device_time',
                value: (p.value ?? null) as Prisma.InputJsonValue,
                result,
                device_time: deviceTime,
              },
            },
            tx,
          );
        }
        return {
          status: 'applied',
          entity: { answer_id: existing.id, result: existing.result, superseded: true },
        };
      }
      // Incoming vence (device_time >= atual): registra a versão anterior antes de sobrescrever.
      if (orgId) {
        await this.audit.record(
          {
            orgId,
            actorId: existing.answeredBy,
            action: 'answer.superseded',
            entityType: 'answer',
            entityId: existing.id,
            diff: {
              reason: 'overwritten',
              value: existing.value as Prisma.InputJsonValue,
              result: existing.result,
              device_time: existing.deviceTime.toISOString(),
            },
          },
          tx,
        );
      }
    }

    const answer = await tx.answer.upsert({
      where: {
        executionId_templateItemId: {
          executionId: p.execution_id,
          templateItemId: p.item_id,
        },
      },
      update: {
        value,
        result,
        note: p.note ?? null,
        answeredBy: userId,
        deviceTime: incomingDeviceTime,
        origin: 'offline',
      },
      create: {
        executionId: p.execution_id,
        templateItemId: p.item_id,
        value,
        result,
        note: p.note ?? null,
        answeredBy: userId,
        deviceTime: incomingDeviceTime,
        origin: 'offline',
      },
    });
    return { status: 'applied', entity: { answer_id: answer.id, result } };
  }

  /** Organização dona de uma execução — para escopar a trilha de auditoria (RN-J01). */
  private async orgOf(tx: Prisma.TransactionClient, executionId: string): Promise<string | null> {
    const e = await tx.execution.findUnique({
      where: { id: executionId },
      select: { organizationId: true },
    });
    return e?.organizationId ?? null;
  }

  /**
   * Cenário 5 (doc 05 §6) — a foto sobe ao storage à parte (POST /uploads, retry
   * exponencial no cliente) e chega aqui só como chave + metadados. A conclusão
   * não espera o upload (RN-E09): esta mutação anexa a evidência quando a rede volta.
   *
   * Cria/garante a Answer do item de foto (result `pass`) e grava a Photo. Como o
   * lote é idempotente por client_uuid, reenviar o mesmo blob não duplica a Photo.
   */
  private async handlePhoto(
    tx: Prisma.TransactionClient,
    userId: string,
    p: {
      execution_id: string;
      item_id: string;
      s3_key: string;
      content_hash: string;
      width: number;
      height: number;
      bytes: number;
    },
    deviceTime: string,
  ): Promise<Outcome> {
    const item = await tx.templateItem.findUnique({
      where: { id: p.item_id },
      select: { type: true },
    });
    if (!item) return { status: 'rejected', code: 'item_not_found' };
    if (item.type !== 'photo') return { status: 'rejected', code: 'item_not_photo' };

    const answer = await tx.answer.upsert({
      where: {
        executionId_templateItemId: {
          executionId: p.execution_id,
          templateItemId: p.item_id,
        },
      },
      // A resposta de um item de foto não carrega valor — a evidência vive em `photos`.
      update: {},
      create: {
        executionId: p.execution_id,
        templateItemId: p.item_id,
        value: Prisma.JsonNull,
        result: 'pass',
        answeredBy: userId,
        deviceTime: new Date(deviceTime),
        origin: 'offline',
      },
    });
    const photo = await tx.photo.create({
      data: {
        answerId: answer.id,
        s3Key: p.s3_key,
        contentHash: p.content_hash,
        width: p.width,
        height: p.height,
        bytes: p.bytes,
        uploadedAt: new Date(),
      },
    });
    return { status: 'applied', entity: { photo_id: photo.id, answer_id: answer.id } };
  }

  private async handleComplete(
    tx: Prisma.TransactionClient,
    userId: string,
    p: { execution_id: string; signature_key: string },
    deviceTime: string,
  ): Promise<Outcome> {
    const exec = await tx.execution.findUnique({ where: { id: p.execution_id } });
    if (!exec) return { status: 'rejected', code: 'execution_not_found' };

    // Cenário 1 (RN-E08) — já concluída. A 1ª conclusão (hora de servidor) vence.
    if (exec.status === 'completed' || exec.status === 'completed_late') {
      // Mesma pessoa reenviando (double-tap) → idempotente.
      if (exec.completedBy === userId) {
        return { status: 'applied', entity: { execution_id: exec.id, status: exec.status } };
      }
      // Outro operador também concluiu offline: a 2ª conclusão é preservada como
      // `execucao_duplicada` anexada à principal (duplicateOfId) — nada se perde — e
      // o Gestor é notificado. scheduleId fica nulo para não colidir com o índice de
      // materialização (uma execução real por agendamento×data×janela).
      return this.completeAsDuplicate(tx, userId, exec, p.signature_key);
    }

    const now = new Date();
    // Quando o trabalho de fato terminou = maior device_time entre as respostas e a
    // conclusão. Offline, todos são capturados no aparelho (dentro da janela); o sync
    // chega depois. A hora do servidor (`now`) é a autoritativa para prazos (RN-E06).
    const lastAnswer = await tx.answer.aggregate({
      where: { executionId: p.execution_id },
      _max: { deviceTime: true },
    });
    const completeDeviceTime = new Date(deviceTime);
    const workDoneAt =
      lastAnswer._max.deviceTime && lastAnswer._max.deviceTime > completeDeviceTime
        ? lastAnswer._max.deviceTime
        : completeDeviceTime;
    const withinWindow = workDoneAt <= exec.windowClosesAt;
    const serverLate = now > exec.windowClosesAt;
    const expired = now > exec.expiresAt || exec.status === 'missed';

    // Cenário 4 (RN-E06) — expirou no servidor E o trabalho foi feito fora da janela
    // (device_time): rejeita a conclusão. As respostas já gravadas ficam preservadas
    // como anotação; a UI explica o motivo.
    if (expired && !withinWindow) {
      return { status: 'rejected', code: 'window_expired' };
    }

    // Dentro da janela por device_time → conta no prazo (`completed`); se o servidor
    // recebeu após a janela, marca `sync_tardio` (lateSync) para auditoria de fraude
    // (RN-E06). Fora da janela mas ainda na tolerância → `completed_late` (RN-D05).
    const status = withinWindow ? 'completed' : 'completed_late';
    const lateSync = withinWindow && serverLate;
    await tx.execution.update({
      where: { id: p.execution_id },
      data: {
        status,
        completedAt: now,
        completedBy: userId,
        signatureS3Key: p.signature_key,
        lateSync,
      },
    });
    // RN-G01 — abre NC crítica automática por item crítico reprovado, na mesma transação.
    await this.issues.createAutoIssues(tx, {
      executionId: p.execution_id,
      orgId: exec.organizationId,
      unitId: exec.unitId,
      actorId: userId,
    });
    return { status: 'applied', entity: { execution_id: p.execution_id, status, late_sync: lateSync } };
  }

  /**
   * Cenário 1 (RN-E08) — dois operadores concluíram a MESMA execução offline. A
   * primeira conclusão a chegar no servidor é a principal; esta (segunda) vira uma
   * `execucao_duplicada` anexada, com a assinatura de quem a concluiu, e o Gestor é
   * notificado. As respostas (mescladas por LWW na principal, cenário 2) continuam
   * lá com histórico na trilha — nada se perde.
   */
  private async completeAsDuplicate(
    tx: Prisma.TransactionClient,
    userId: string,
    original: {
      id: string;
      organizationId: string;
      unitId: string;
      occurrenceLabel: string | null;
      templateVersionId: string;
      status: 'completed' | 'completed_late' | string;
      scheduledDate: Date;
      windowOpensAt: Date;
      windowClosesAt: Date;
      expiresAt: Date;
      startedAt: Date | null;
      isAdhoc: boolean;
    },
    signatureKey: string,
  ): Promise<Outcome> {
    const now = new Date();
    const status = (original.status === 'completed_late' ? 'completed_late' : 'completed') as
      | 'completed'
      | 'completed_late';
    const duplicate = await tx.execution.create({
      data: {
        organizationId: original.organizationId,
        unitId: original.unitId,
        scheduleId: null, // não é uma ocorrência real: não entra no índice de materialização
        occurrenceLabel: original.occurrenceLabel,
        templateVersionId: original.templateVersionId,
        status,
        scheduledDate: original.scheduledDate,
        windowOpensAt: original.windowOpensAt,
        windowClosesAt: original.windowClosesAt,
        expiresAt: original.expiresAt,
        assignedUserId: userId,
        startedAt: original.startedAt,
        completedAt: now,
        completedBy: userId,
        signatureS3Key: signatureKey,
        isAdhoc: original.isAdhoc,
        duplicateOfId: original.id,
        clientUuid: randomUUID(),
      },
      select: { id: true },
    });
    // Notifica o Gestor (RN-E08) — por ora via trilha de auditoria; o push/central
    // in-app entra com o módulo de notificações (E07).
    await this.audit.record(
      {
        orgId: original.organizationId,
        actorId: userId,
        action: 'execution.duplicate_completion',
        entityType: 'execution',
        entityId: original.id,
        diff: { duplicate_id: duplicate.id, completed_by: userId },
      },
      tx,
    );
    return {
      status: 'applied',
      entity: { execution_id: duplicate.id, duplicate_of: original.id, status: 'execucao_duplicada' },
    };
  }

  private async handleSign(
    tx: Prisma.TransactionClient,
    _userId: string,
    p: { execution_id: string; signature_key: string },
  ): Promise<Outcome> {
    const updated = await tx.execution.updateMany({
      where: { id: p.execution_id },
      data: { signatureS3Key: p.signature_key },
    });
    return updated.count === 1
      ? { status: 'applied', entity: { execution_id: p.execution_id } }
      : { status: 'rejected', code: 'execution_not_found' };
  }
}
