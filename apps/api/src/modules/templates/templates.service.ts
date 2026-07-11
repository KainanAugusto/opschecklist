import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { itemConfigSchemaFor } from '@opsck/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateTemplateDto, NewVersionDto, PublishDto } from './dto';

type TemplateWithVersion = Prisma.TemplateGetPayload<{
  include: { currentVersion: { select: { name: true; version: true } } };
}>;

type TemplateDetail = Prisma.TemplateGetPayload<{
  include: {
    currentVersion: { include: { items: true } };
    publications: { select: { unitId: true; sectorId: true } };
  };
}>;

type TemplateItemInput = CreateTemplateDto['items'][number];

function itemRows(versionId: string, items: TemplateItemInput[]) {
  return items.map((item, position) => ({
    templateVersionId: versionId,
    position,
    type: item.type,
    label: item.label,
    critical: item.critical,
    config: itemConfigSchemaFor(item.type).parse(item.config) as Prisma.InputJsonValue,
  }));
}

@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(orgId: string) {
    return this.prisma.template.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      include: {
        currentVersion: {
          select: { name: true, version: true, _count: { select: { items: true } } },
        },
        publications: { select: { unitId: true, sectorId: true } },
      },
    });
  }

  async detail(orgId: string, id: string): Promise<TemplateDetail> {
    const template = await this.prisma.template.findFirst({
      where: { id, organizationId: orgId },
      include: {
        currentVersion: { include: { items: { orderBy: { position: 'asc' } } } },
        publications: { select: { unitId: true, sectorId: true } },
      },
    });
    if (!template) throw new NotFoundException({ type: 'not_found', title: 'Template não encontrado' });
    return template;
  }

  /** Cria template já com a versão 1 (RN-C01/C02). */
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
      await tx.templateItem.createMany({ data: itemRows(version.id, dto.items) });
      await tx.template.update({
        where: { id: template.id },
        data: { currentVersionId: version.id },
      });
      await this.audit.record(
        {
          orgId,
          actorId: userId,
          action: 'template.create',
          entityType: 'template',
          entityId: template.id,
          diff: { name: dto.name, items: dto.items.length },
        },
        tx,
      );
      return template.id;
    });
    return this.withVersion(id);
  }

  /**
   * RN-C05 — editar template publicado gera NOVA versão; execuções passadas
   * permanecem vinculadas à versão antiga. Grava diff simples na auditoria.
   */
  async createVersion(
    orgId: string,
    userId: string,
    id: string,
    dto: NewVersionDto,
  ): Promise<TemplateWithVersion> {
    const tpl = await this.prisma.template.findFirst({
      where: { id, organizationId: orgId },
      include: { currentVersion: { include: { items: { orderBy: { position: 'asc' } } } } },
    });
    if (!tpl) throw new NotFoundException({ type: 'not_found', title: 'Template não encontrado' });
    if (tpl.archivedAt) {
      throw new UnprocessableEntityException({ type: 'archived', title: 'Template arquivado' });
    }

    const nextVersion = (tpl.currentVersion?.version ?? 0) + 1;
    const before = (tpl.currentVersion?.items ?? []).map((i) => i.label);
    const after = dto.items.map((i) => i.label);

    await this.prisma.$transaction(async (tx) => {
      const version = await tx.templateVersion.create({
        data: {
          templateId: id,
          version: nextVersion,
          name: dto.name,
          description: dto.description,
          createdBy: userId,
        },
      });
      await tx.templateItem.createMany({ data: itemRows(version.id, dto.items) });
      await tx.template.update({ where: { id }, data: { currentVersionId: version.id } });
      await this.audit.record(
        {
          orgId,
          actorId: userId,
          action: 'template.version',
          entityType: 'template',
          entityId: id,
          diff: {
            from: tpl.currentVersion?.version ?? null,
            to: nextVersion,
            added: after.filter((l) => !before.includes(l)),
            removed: before.filter((l) => !after.includes(l)),
            itemsBefore: before.length,
            itemsAfter: after.length,
          },
        },
        tx,
      );
    });
    return this.withVersion(id);
  }

  /** RN-C01 — publica o template em unidades/setores. Substitui as publicações. */
  async publish(orgId: string, userId: string, id: string, dto: PublishDto): Promise<TemplateDetail> {
    const tpl = await this.prisma.template.findFirst({ where: { id, organizationId: orgId } });
    if (!tpl) throw new NotFoundException({ type: 'not_found', title: 'Template não encontrado' });

    const unitIds = [...new Set(dto.publications.map((p) => p.unitId))];
    const unitCount = await this.prisma.unit.count({
      where: { organizationId: orgId, id: { in: unitIds } },
    });
    if (unitCount !== unitIds.length) {
      throw new NotFoundException({ type: 'unit_not_found', title: 'Unidade inexistente na organização' });
    }

    // dedupe por (unitId, sectorId)
    const seen = new Set<string>();
    const pubs = dto.publications.filter((p) => {
      const key = `${p.unitId}:${p.sectorId ?? ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.templatePublication.deleteMany({ where: { templateId: id } });
      await tx.templatePublication.createMany({
        data: pubs.map((p) => ({ templateId: id, unitId: p.unitId, sectorId: p.sectorId ?? null })),
      });
      await this.audit.record(
        {
          orgId,
          actorId: userId,
          action: 'template.publish',
          entityType: 'template',
          entityId: id,
          diff: { units: unitIds },
        },
        tx,
      );
    });
    return this.detail(orgId, id);
  }

  /** RN-C06 — arquivar ≠ excluir. Idempotente. */
  async archive(orgId: string, userId: string, id: string): Promise<TemplateWithVersion> {
    const template = await this.prisma.template.findFirst({
      where: { id, organizationId: orgId },
    });
    if (!template) throw new NotFoundException({ type: 'not_found', title: 'Template não encontrado' });
    if (!template.archivedAt) {
      await this.prisma.$transaction(async (tx) => {
        await tx.template.update({ where: { id }, data: { archivedAt: new Date() } });
        await this.audit.record(
          { orgId, actorId: userId, action: 'template.archive', entityType: 'template', entityId: id },
          tx,
        );
      });
    }
    return this.withVersion(id);
  }

  /** Duplica a versão corrente como um novo template editável. */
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
      await this.audit.record(
        {
          orgId,
          actorId: userId,
          action: 'template.duplicate',
          entityType: 'template',
          entityId: template.id,
          diff: { from: id },
        },
        tx,
      );
      return template.id;
    });
    return this.withVersion(newId);
  }

  auditTrail(orgId: string, id: string) {
    return this.audit.list(orgId, 'template', id);
  }

  private withVersion(id: string): Promise<TemplateWithVersion> {
    return this.prisma.template.findUniqueOrThrow({
      where: { id },
      include: { currentVersion: { select: { name: true, version: true } } },
    });
  }
}
