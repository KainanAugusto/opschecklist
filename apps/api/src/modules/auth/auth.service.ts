import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { Prisma, type Organization, type Unit, type User } from '@prisma/client';
import { itemConfigSchemaFor } from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { RegisterDto } from './dto';

/** Slug URL-safe a partir de um nome (sem acentos, minúsculo). */
function slugify(input: string): string {
  return (
    input
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'org'
  );
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * S01.1 — cria conta + organização + 1ª unidade numa transação (RN-A01/A03/B03).
   * O criador nasce Admin ativo. E-mail de verificação fica para o módulo de
   * notificações (S7); não bloqueamos o onboarding por ele (doc 01 — ativação).
   */
  async register(
    dto: RegisterDto,
  ): Promise<{ organization: Organization; user: User; unit: Unit }> {
    const slug = await this.uniqueSlug(dto.organizationName);
    const passwordHash = await hash(dto.password); // @node-rs/argon2 → argon2id (RN/NFR-05)

    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: { name: dto.organizationName, slug, locale: dto.locale, plan: 'free' },
      });
      const user = await tx.user.create({
        data: {
          organizationId: organization.id,
          name: dto.name,
          email: dto.email,
          passwordHash,
          role: 'admin',
          status: 'active',
          locale: dto.locale,
        },
      });
      const unit = await tx.unit.create({
        data: { organizationId: organization.id, name: dto.unitName, timezone: dto.timezone },
      });
      await tx.userUnit.create({ data: { userId: user.id, unitId: unit.id } });

      // Continuidade do funil (RN-K02): a conta nasce com o checklist do gerador
      // público já importado como template editável (versão 1).
      if (dto.importChecklist) {
        await this.importFunnelChecklist(tx, organization.id, user.id, dto.importChecklist);
      }
      return { organization, user, unit };
    });
  }

  /** Copia o checklist do funil como template da nova organização (RN-K02). */
  private async importFunnelChecklist(
    tx: Prisma.TransactionClient,
    orgId: string,
    userId: string,
    checklist: NonNullable<RegisterDto['importChecklist']>,
  ): Promise<void> {
    const template = await tx.template.create({
      data: { organizationId: orgId, createdBy: userId },
    });
    const version = await tx.templateVersion.create({
      data: { templateId: template.id, version: 1, name: checklist.title, createdBy: userId },
    });
    await tx.templateItem.createMany({
      data: checklist.items.map((it, position) => ({
        templateVersionId: version.id,
        position,
        type: it.type,
        label: it.label,
        critical: it.critical ?? false,
        config: itemConfigSchemaFor(it.type).parse({}) as Prisma.InputJsonValue,
      })),
    });
    await tx.template.update({
      where: { id: template.id },
      data: { currentVersionId: version.id },
    });
  }

  /**
   * Valida credenciais. E-mail é único por organização (RN-A05), não global —
   * então buscamos todos os candidatos ativos e a senha desempata a organização.
   */
  async validateCredentials(email: string, password: string): Promise<User | null> {
    const candidates = await this.prisma.user.findMany({
      where: { email, status: 'active', passwordHash: { not: null } },
    });
    for (const user of candidates) {
      if (user.passwordHash && (await verify(user.passwordHash, password))) {
        return user;
      }
    }
    return null;
  }

  findActiveUser(userId: string, orgId: string): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: { id: userId, organizationId: orgId, status: 'active' },
    });
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base = slugify(name);
    let slug = base;
    let n = 1;
    while (await this.prisma.organization.findUnique({ where: { slug } })) {
      n += 1;
      slug = `${base}-${n}`;
    }
    return slug;
  }
}
