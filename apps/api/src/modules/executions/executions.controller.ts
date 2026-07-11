import { Controller, Get, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { ExecutionStatus } from '@opsck/shared';
import { type $Enums } from '@prisma/client';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ExecutionsService } from './executions.service';

@UseGuards(JwtAuthGuard)
@Controller('executions')
export class ExecutionsController {
  constructor(private readonly executions: ExecutionsService) {}

  /** GET /v1/executions?unit=&status= — fila e histórico (S04.1, índice quente). */
  @Get()
  async list(
    @CurrentUser() auth: AuthContext,
    @Query('unit') unitId?: string,
    @Query('status') status?: string,
  ) {
    const requested = status ? status.split(',').map((s) => s.trim()) : [];
    const statuses = requested.filter((s): s is $Enums.ExecutionStatus =>
      (ExecutionStatus.options as readonly string[]).includes(s),
    );

    const rows = await this.executions.listForUnit(
      auth.orgId,
      unitId,
      statuses.length ? statuses : undefined,
    );
    return {
      data: rows.map((e) => ({
        id: e.id,
        status: e.status,
        occurrenceLabel: e.occurrenceLabel,
        template: e.templateVersion.name,
        windowOpensAt: e.windowOpensAt.toISOString(),
        windowClosesAt: e.windowClosesAt.toISOString(),
        expiresAt: e.expiresAt.toISOString(),
        assignedUser: e.assignedUser ? { id: e.assignedUser.id, name: e.assignedUser.name } : null,
      })),
    };
  }

  /** GET /v1/executions/:id — detalhe da execução (S04.4 executar; S06.2 registro). */
  @Get(':id')
  async detail(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    const e = await this.executions.getDetail(auth.orgId, id);
    if (!e) {
      throw new NotFoundException({ type: 'execution_not_found', title: 'Execução não encontrada' });
    }
    const answerByItem = new Map(e.answers.map((a) => [a.templateItemId, a]));
    return {
      id: e.id,
      status: e.status,
      occurrenceLabel: e.occurrenceLabel,
      template: e.templateVersion.name,
      unitId: e.unitId,
      windowOpensAt: e.windowOpensAt.toISOString(),
      windowClosesAt: e.windowClosesAt.toISOString(),
      expiresAt: e.expiresAt.toISOString(),
      startedAt: e.startedAt?.toISOString() ?? null,
      completedAt: e.completedAt?.toISOString() ?? null,
      completedBy: e.completedByUser
        ? { id: e.completedByUser.id, name: e.completedByUser.name }
        : null,
      lateSync: e.lateSync,
      assignedUser: e.assignedUser ? { id: e.assignedUser.id, name: e.assignedUser.name } : null,
      items: e.templateVersion.items.map((it) => {
        const a = answerByItem.get(it.id);
        return {
          id: it.id,
          position: it.position,
          type: it.type,
          label: it.label,
          critical: it.critical,
          config: it.config,
          answer: a
            ? {
                value: a.value,
                result: a.result,
                note: a.note,
                deviceTime: a.deviceTime.toISOString(),
                serverTime: a.serverTime.toISOString(),
                origin: a.origin,
              }
            : null,
        };
      }),
    };
  }
}
