import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ExecutionStatus } from '@opsck/shared';
import { type $Enums } from '@prisma/client';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ExecutionsService } from './executions.service';
import {
  adhocExecutionSchema,
  rectificationSchema,
  type AdhocExecutionDto,
  type RectificationDto,
} from './dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('executions')
export class ExecutionsController {
  constructor(private readonly executions: ExecutionsService) {}

  /** POST /v1/executions — inicia execução avulsa (RN-D07, S04.5). Gestor/Admin. */
  @Post()
  @Roles('admin', 'manager')
  async createAdhoc(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(adhocExecutionSchema)) dto: AdhocExecutionDto,
  ) {
    const res = await this.executions.createAdhoc(auth.orgId, dto);
    if ('error' in res) {
      throw new BadRequestException({
        type: res.error,
        title:
          res.error === 'not_published'
            ? 'Este template não está publicado na unidade escolhida.'
            : 'Template indisponível para execução.',
      });
    }
    return { id: res.execution.id, status: res.execution.status };
  }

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
        isAdhoc: e.isAdhoc,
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
      isAdhoc: e.isAdhoc,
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
      // Chave da assinatura: só quando é evidência real de storage (não o marcador
      // offline `sig:...`). O front monta a URL /v1/files/<key> (RN-E04).
      signatureKey:
        e.signatureS3Key && e.signatureS3Key.includes('/signatures/') ? e.signatureS3Key : null,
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
                author: a.answeredByUser.name,
                // Evidências (RN-E09): só as já sincronizadas ao storage. O front
                // monta a URL /v1/files/<key>; as pendentes ficam no device.
                photos: a.photos
                  .filter((ph) => ph.uploadedAt != null)
                  .map((ph) => ({ id: ph.id, key: ph.s3Key, width: ph.width, height: ph.height })),
              }
            : null,
        };
      }),
      rectifications: e.rectifications.map((r) => ({
        id: r.id,
        note: r.note,
        author: r.author.name,
        createdAt: r.createdAt.toISOString(),
      })),
      duplicates: e.duplicates.map((d) => ({
        id: d.id,
        completedBy: d.completedByUser?.name ?? null,
        completedAt: d.completedAt?.toISOString() ?? null,
      })),
    };
  }

  /** POST /v1/executions/:id/rectifications — anotação de retificação (RN-E05, S06.2). */
  @Post(':id/rectifications')
  @Roles('admin', 'manager')
  async rectify(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rectificationSchema)) dto: RectificationDto,
  ) {
    const res = await this.executions.addRectification(auth.orgId, id, auth.userId, dto.note);
    if ('error' in res) {
      throw new NotFoundException({ type: 'execution_not_found', title: 'Execução não encontrada' });
    }
    return {
      id: res.rectification.id,
      note: res.rectification.note,
      author: res.rectification.author.name,
      createdAt: res.rectification.createdAt.toISOString(),
    };
  }
}
