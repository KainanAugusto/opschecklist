import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import {
  answerPayload,
  claimPayload,
  completePayload,
  evaluateAnswerResult,
  releasePayload,
  signPayload,
  type ItemType,
  type SyncMutation,
} from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';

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
  constructor(private readonly prisma: PrismaService) {}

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
        return this.handleComplete(tx, userId, completePayload.parse(m.payload));
      case 'execution.sign':
        return this.handleSign(tx, userId, signPayload.parse(m.payload));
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
    const result = evaluateAnswerResult(item.type as ItemType, item.config, p.value);
    const answer = await tx.answer.upsert({
      where: {
        executionId_templateItemId: {
          executionId: p.execution_id,
          templateItemId: p.item_id,
        },
      },
      update: {
        value: p.value as Prisma.InputJsonValue,
        result,
        note: p.note ?? null,
        answeredBy: userId,
        deviceTime: new Date(deviceTime),
        origin: 'offline',
      },
      create: {
        executionId: p.execution_id,
        templateItemId: p.item_id,
        value: p.value as Prisma.InputJsonValue,
        result,
        note: p.note ?? null,
        answeredBy: userId,
        deviceTime: new Date(deviceTime),
        origin: 'offline',
      },
    });
    return { status: 'applied', entity: { answer_id: answer.id, result } };
  }

  private async handleComplete(
    tx: Prisma.TransactionClient,
    userId: string,
    p: { execution_id: string; signature_key: string },
  ): Promise<Outcome> {
    const exec = await tx.execution.findUnique({ where: { id: p.execution_id } });
    if (!exec) return { status: 'rejected', code: 'execution_not_found' };

    const now = new Date();
    // Concluída fora da janela mas dentro da tolerância → completed_late (RN-D05).
    const late = now > exec.windowClosesAt;
    const status = late ? 'completed_late' : 'completed';
    await tx.execution.update({
      where: { id: p.execution_id },
      data: {
        status,
        completedAt: now,
        completedBy: userId,
        signatureS3Key: p.signature_key,
      },
    });
    return { status: 'applied', entity: { execution_id: p.execution_id, status } };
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
