import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type $Enums } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

type ExecStatus = $Enums.ExecutionStatus;

/** Janela padrão de uma execução avulsa: 4h para executar, +4h de tolerância. */
const ADHOC_WINDOW_MS = 4 * 60 * 60 * 1000;

@Injectable()
export class ExecutionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Anotação de retificação (RN-E05) — a resposta original nunca muda; o Gestor/
   * Admin registra uma correção datada e assinada. Gravada com a auditoria (RN-J01).
   */
  async addRectification(orgId: string, executionId: string, authorId: string, note: string) {
    const exec = await this.prisma.execution.findFirst({
      where: { id: executionId, organizationId: orgId },
      select: { id: true },
    });
    if (!exec) return { error: 'not_found' as const };

    const rectification = await this.prisma.$transaction(async (tx) => {
      const created = await tx.rectification.create({
        data: { executionId, organizationId: orgId, authorId, note },
        select: { id: true, note: true, createdAt: true, author: { select: { name: true } } },
      });
      await this.audit.record(
        {
          orgId,
          actorId: authorId,
          action: 'execution.rectified',
          entityType: 'execution',
          entityId: executionId,
          diff: { note },
        },
        tx,
      );
      return created;
    });
    return { rectification };
  }

  /**
   * Inicia uma execução avulsa (RN-D07) — Gestor/Admin, a partir de um template
   * PUBLICADO na unidade. Nasce `available` e marcada `avulsa` (isAdhoc).
   */
  async createAdhoc(orgId: string, input: { templateId: string; unitId: string; sectorId?: string | null }) {
    const template = await this.prisma.template.findFirst({
      where: { id: input.templateId, organizationId: orgId, archivedAt: null },
      select: { currentVersionId: true },
    });
    if (!template?.currentVersionId) return { error: 'template_unavailable' as const };

    const published = await this.prisma.templatePublication.findFirst({
      where: { templateId: input.templateId, unitId: input.unitId },
      select: { id: true },
    });
    if (!published) return { error: 'not_published' as const };

    const now = new Date();
    const execution = await this.prisma.execution.create({
      data: {
        organizationId: orgId,
        unitId: input.unitId,
        scheduleId: null,
        occurrenceLabel: null,
        templateVersionId: template.currentVersionId,
        status: 'available',
        isAdhoc: true,
        scheduledDate: now,
        windowOpensAt: now,
        windowClosesAt: new Date(now.getTime() + ADHOC_WINDOW_MS),
        expiresAt: new Date(now.getTime() + 2 * ADHOC_WINDOW_MS),
        clientUuid: randomUUID(),
      },
    });
    return { execution };
  }

  /**
   * Detalhe de uma execução (S04.4 tela de execução, S06.2 registro imutável) —
   * itens do template na ordem + respostas já dadas. Escopo por organização.
   */
  getDetail(orgId: string, executionId: string) {
    return this.prisma.execution.findFirst({
      where: { id: executionId, organizationId: orgId },
      include: {
        templateVersion: {
          select: {
            name: true,
            items: {
              orderBy: { position: 'asc' },
              select: { id: true, position: true, type: true, label: true, critical: true, config: true },
            },
          },
        },
        assignedUser: { select: { id: true, name: true } },
        completedByUser: { select: { id: true, name: true } },
        answers: {
          select: {
            templateItemId: true,
            value: true,
            result: true,
            note: true,
            deviceTime: true,
            serverTime: true,
            origin: true,
            answeredByUser: { select: { name: true } },
            photos: {
              orderBy: { createdAt: 'asc' },
              select: { id: true, s3Key: true, width: true, height: true, uploadedAt: true },
            },
          },
        },
        rectifications: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, note: true, createdAt: true, author: { select: { name: true } } },
        },
        // Conclusões duplicadas anexadas (RN-E08, cenário 1): outro operador também
        // concluiu offline; a principal venceu e estas ficam preservadas aqui.
        duplicates: {
          orderBy: { completedAt: 'asc' },
          select: {
            id: true,
            completedAt: true,
            completedByUser: { select: { name: true } },
          },
        },
      },
    });
  }

  /** Fila do operador (S04.1) — por unidade e status, ordenada por urgência de janela. */
  listForUnit(orgId: string, unitId?: string, statuses?: ExecStatus[]) {
    return this.prisma.execution.findMany({
      where: {
        organizationId: orgId,
        ...(unitId ? { unitId } : {}),
        ...(statuses?.length ? { status: { in: statuses } } : {}),
      },
      orderBy: [{ windowClosesAt: 'asc' }],
      take: 200,
      include: {
        templateVersion: { select: { name: true } },
        assignedUser: { select: { id: true, name: true } },
      },
    });
  }

  /**
   * Transições de estado por tempo (RN-D05). Idempotente — reexecução não muda
   * nada além do necessário. Ordem importa: abrir → atrasar → perder.
   */
  async runTransitions(now: Date = new Date()): Promise<{
    opened: number;
    overdue: number;
    missed: number;
  }> {
    // scheduled → available na abertura da janela
    const opened = await this.prisma.execution.updateMany({
      where: { status: 'scheduled', windowOpensAt: { lte: now } },
      data: { status: 'available' },
    });
    // disponível/em andamento → atrasada após a janela, ainda dentro da tolerância
    const overdue = await this.prisma.execution.updateMany({
      where: {
        status: { in: ['available', 'in_progress'] },
        windowClosesAt: { lt: now },
        expiresAt: { gte: now },
      },
      data: { status: 'overdue' },
    });
    // passou a tolerância sem conclusão → perdida
    const missed = await this.prisma.execution.updateMany({
      where: {
        status: { in: ['available', 'in_progress', 'overdue'] },
        expiresAt: { lt: now },
      },
      data: { status: 'missed' },
    });
    return { opened: opened.count, overdue: overdue.count, missed: missed.count };
  }
}
