import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ItemType, itemConfigSchemaFor } from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

interface PublicItem {
  type: ItemType;
  label: string;
  critical?: boolean;
  config?: Record<string, unknown>;
}

@Injectable()
export class PublicLibraryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Biblioteca pública por segmento/locale (S02.3, RN-K03). */
  list(locale: string) {
    return this.prisma.publicTemplate.findMany({
      where: { published: true, locale },
      orderBy: [{ segment: 'asc' }, { title: 'asc' }],
    });
  }

  detail(id: string) {
    return this.prisma.publicTemplate.findFirst({ where: { id, published: true } });
  }

  /**
   * Importar (S02.3) = COPIAR o modelo público para a organização como template
   * editável próprio. Nada fica ligado ao original — vira versão 1 da org.
   */
  async importToOrg(orgId: string, userId: string, publicId: string) {
    const pub = await this.prisma.publicTemplate.findFirst({
      where: { id: publicId, published: true },
    });
    if (!pub) return { error: 'not_found' as const };

    const raw = Array.isArray(pub.items) ? (pub.items as unknown as PublicItem[]) : [];
    const items = raw.filter((it) => (ItemType.options as readonly string[]).includes(it.type));

    const templateId = await this.prisma.$transaction(async (tx) => {
      const template = await tx.template.create({
        data: { organizationId: orgId, createdBy: userId },
      });
      const version = await tx.templateVersion.create({
        data: { templateId: template.id, version: 1, name: pub.title, createdBy: userId },
      });
      if (items.length) {
        await tx.templateItem.createMany({
          data: items.map((it, position) => ({
            templateVersionId: version.id,
            position,
            type: it.type,
            label: it.label,
            critical: it.critical ?? false,
            config: itemConfigSchemaFor(it.type).parse(it.config ?? {}) as Prisma.InputJsonValue,
          })),
        });
      }
      await tx.template.update({
        where: { id: template.id },
        data: { currentVersionId: version.id },
      });
      await this.audit.record(
        {
          orgId,
          actorId: userId,
          action: 'template.import',
          entityType: 'template',
          entityId: template.id,
          diff: { fromPublic: pub.slug, items: items.length },
        },
        tx,
      );
      return template.id;
    });
    return { templateId };
  }
}
