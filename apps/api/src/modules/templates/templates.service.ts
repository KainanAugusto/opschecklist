import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { itemConfigSchemaFor } from '@opsck/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { CreateTemplateDto } from './dto';

/** Template com a versão corrente (para as respostas da API). */
type TemplateWithVersion = Prisma.TemplateGetPayload<{
  include: { currentVersion: { select: { name: true; version: true } } };
}>;

@Injectable()
export class TemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Cria template já com a versão 1 e seus itens (RN-C01/C02/C05). */
  async create(orgId: string, userId: string, dto: CreateTemplateDto): Promise<TemplateWithVersion> {
    const id = await this.prisma.$transaction(async (tx) => {
      const template = await tx.template.create({
        data: { organizationId: orgId, createdBy: userId },
      });
      const version = await tx.templateVersion.create({
        data: {
          templateId: template.id,
          version: 1,
          name: dto.name,
          description: dto.description,
          createdBy: userId,
        },
      });
      await tx.templateItem.createMany({
        data: dto.items.map((item, position) => ({
          templateVersionId: version.id,
          position,
          type: item.type,
          label: item.label,
          critical: item.critical,
          // normaliza a config (aplica defaults do schema do tipo).
          config: itemConfigSchemaFor(item.type).parse(item.config) as Prisma.InputJsonValue,
        })),
      });
      await tx.template.update({
        where: { id: template.id },
        data: { currentVersionId: version.id },
      });
      return template.id;
    });
    return this.withVersion(id);
  }

  /** RN-C06 — arquivar ≠ excluir. Idempotente. Não há exclusão física. */
  async archive(orgId: string, id: string): Promise<TemplateWithVersion> {
    const template = await this.prisma.template.findFirst({
      where: { id, organizationId: orgId },
    });
    if (!template) throw new NotFoundException({ type: 'not_found', title: 'Template não encontrado' });
    if (!template.archivedAt) {
      await this.prisma.template.update({ where: { id }, data: { archivedAt: new Date() } });
    }
    return this.withVersion(id);
  }

  /** S02.4 — duplica a versão corrente como um novo template editável (versão 1). */
  async duplicate(orgId: string, userId: string, id: string): Promise<TemplateWithVersion> {
    const source = await this.prisma.template.findFirst({
      where: { id, organizationId: orgId },
      include: { currentVersion: { include: { items: { orderBy: { position: 'asc' } } } } },
    });
    if (!source) throw new NotFoundException({ type: 'not_found', title: 'Template não encontrado' });
    if (!source.currentVersion) {
      throw new UnprocessableEntityException({ type: 'no_version', title: 'Template sem versão para copiar' });
    }
    const src = source.currentVersion;

    const newId = await this.prisma.$transaction(async (tx) => {
      const template = await tx.template.create({
        data: { organizationId: orgId, createdBy: userId },
      });
      const version = await tx.templateVersion.create({
        data: {
          templateId: template.id,
          version: 1,
          name: `${src.name} (cópia)`,
          description: src.description,
          createdBy: userId,
        },
      });
      await tx.templateItem.createMany({
        data: src.items.map((item) => ({
          templateVersionId: version.id,
          position: item.position,
          type: item.type,
          label: item.label,
          critical: item.critical,
          config: item.config as Prisma.InputJsonValue,
        })),
      });
      await tx.template.update({
        where: { id: template.id },
        data: { currentVersionId: version.id },
      });
      return template.id;
    });
    return this.withVersion(newId);
  }

  private withVersion(id: string): Promise<TemplateWithVersion> {
    return this.prisma.template.findUniqueOrThrow({
      where: { id },
      include: { currentVersion: { select: { name: true, version: true } } },
    });
  }
}
