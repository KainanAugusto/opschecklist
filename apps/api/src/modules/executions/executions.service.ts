import { Injectable } from '@nestjs/common';
import { type $Enums } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

type ExecStatus = $Enums.ExecutionStatus;

@Injectable()
export class ExecutionsService {
  constructor(private readonly prisma: PrismaService) {}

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
