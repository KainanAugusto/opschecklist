import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import type { Prisma, Template, TemplateVersion } from '@prisma/client';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PlanLimit } from '../billing/plan-limit.decorator';
import { PlanLimitGuard } from '../billing/plan-limit.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TemplatesService } from './templates.service';
import {
  createTemplateSchema,
  newVersionSchema,
  publishSchema,
  type CreateTemplateDto,
  type NewVersionDto,
  type PublishDto,
} from './dto';

type WithVersion = Template & {
  currentVersion: Pick<TemplateVersion, 'name' | 'version'> | null;
};

function toView(t: WithVersion) {
  return {
    id: t.id,
    name: t.currentVersion?.name ?? null,
    version: t.currentVersion?.version ?? null,
    archivedAt: t.archivedAt,
    createdAt: t.createdAt,
  };
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'manager')
@Controller('templates')
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  /** GET /v1/templates — lista com nome, versão, nº de itens e publicações. */
  @Get()
  async list(@CurrentUser() auth: AuthContext) {
    const rows = await this.templates.list(auth.orgId);
    return {
      data: rows.map((t) => ({
        id: t.id,
        name: t.currentVersion?.name ?? null,
        version: t.currentVersion?.version ?? null,
        itemCount: t.currentVersion?._count.items ?? 0,
        publicationCount: t.publications.length,
        publicationUnitIds: [...new Set(t.publications.map((p) => p.unitId))],
        archivedAt: t.archivedAt,
        createdAt: t.createdAt,
      })),
    };
  }

  /** GET /v1/templates/:id — detalhe imutável (versão corrente + itens + publicações). */
  @Get(':id')
  async detail(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    const t = await this.templates.detail(auth.orgId, id);
    return {
      id: t.id,
      archivedAt: t.archivedAt,
      createdAt: t.createdAt,
      currentVersion: t.currentVersion
        ? {
            id: t.currentVersion.id,
            name: t.currentVersion.name,
            version: t.currentVersion.version,
            description: t.currentVersion.description,
            items: t.currentVersion.items.map((it) => ({
              id: it.id,
              position: it.position,
              type: it.type,
              label: it.label,
              critical: it.critical,
              config: it.config,
            })),
          }
        : null,
      publications: t.publications,
    };
  }

  /** GET /v1/templates/:id/audit — trilha (inclui diffs de versão, S02.2). */
  @Get(':id/audit')
  async audit(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    const events = await this.templates.auditTrail(auth.orgId, id);
    return {
      data: events.map((e) => ({
        action: e.action,
        diff: e.diff as Prisma.JsonValue,
        actorId: e.actorId,
        createdAt: e.createdAt,
      })),
    };
  }

  @Post()
  async create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createTemplateSchema)) dto: CreateTemplateDto,
  ) {
    return toView(await this.templates.create(auth.orgId, auth.userId, dto));
  }

  /** POST /v1/templates/:id/versions — RN-C05 (nova versão). */
  @Post(':id/versions')
  async newVersion(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(newVersionSchema)) dto: NewVersionDto,
  ) {
    return toView(await this.templates.createVersion(auth.orgId, auth.userId, id, dto));
  }

  /** POST /v1/templates/:id/publish — RN-C01. Limite de checklists ativos (RN-I02). */
  @UseGuards(PlanLimitGuard)
  @PlanLimit('activeChecklists')
  @Post(':id/publish')
  async publish(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(publishSchema)) dto: PublishDto,
  ) {
    const t = await this.templates.publish(auth.orgId, auth.userId, id, dto);
    return { id: t.id, publications: t.publications };
  }

  @Post(':id/archive')
  async archive(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return toView(await this.templates.archive(auth.orgId, auth.userId, id));
  }

  @Post(':id/duplicate')
  async duplicate(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return toView(await this.templates.duplicate(auth.orgId, auth.userId, id));
  }
}
