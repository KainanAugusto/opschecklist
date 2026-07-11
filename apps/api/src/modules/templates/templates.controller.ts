import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import type { Template, TemplateVersion } from '@prisma/client';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TemplatesService } from './templates.service';
import { createTemplateSchema, type CreateTemplateDto } from './dto';

type TemplateView = Template & {
  currentVersion: Pick<TemplateVersion, 'name' | 'version'> | null;
};

function toView(t: TemplateView) {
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

  /** POST /v1/templates — cria template com versão 1 (mínimo; editor rico é S02.1). */
  @Post()
  async create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(createTemplateSchema)) dto: CreateTemplateDto,
  ) {
    return toView(await this.templates.create(auth.orgId, auth.userId, dto));
  }

  /** POST /v1/templates/:id/archive — RN-C06 (arquivar ≠ excluir). */
  @Post(':id/archive')
  async archive(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return toView(await this.templates.archive(auth.orgId, id));
  }

  /** POST /v1/templates/:id/duplicate — S02.4 (novo template editável). */
  @Post(':id/duplicate')
  async duplicate(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return toView(await this.templates.duplicate(auth.orgId, auth.userId, id));
  }
}
