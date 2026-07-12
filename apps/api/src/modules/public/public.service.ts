import { Injectable } from '@nestjs/common';
import { RN, type ItemType } from '@opsck/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { buildPublicChecklistPdf, type PublicChecklistItem } from '../reports/pdf';

const DEFAULT_LOCALE = 'pt-BR';

interface RawItem {
  label: string;
  type: ItemType;
  critical?: boolean;
  config?: Record<string, unknown>;
}

/**
 * Conteúdo público e funil (E09, RN-K). Sem autenticação: biblioteca SEO
 * (RN-K03), detalhe de modelo e o gerador de PDF com marca d'água (RN-K01),
 * limitado a 3 downloads/dia por dispositivo (RN-K02).
 */
@Injectable()
export class PublicService {
  constructor(private readonly prisma: PrismaService) {}

  /** Modelos publicados por segmento/locale (RN-K03). */
  async list(segment: string | undefined, locale = DEFAULT_LOCALE) {
    const rows = await this.prisma.publicTemplate.findMany({
      where: { published: true, locale, ...(segment ? { segment } : {}) },
      orderBy: [{ segment: 'asc' }, { title: 'asc' }],
    });
    return rows.map((t) => ({
      slug: t.slug,
      segment: t.segment,
      title: t.title,
      description: t.description,
      itemCount: Array.isArray(t.items) ? t.items.length : 0,
    }));
  }

  /** Segmentos distintos com modelos publicados (índice SEO). */
  async segments(locale = DEFAULT_LOCALE) {
    const rows = await this.prisma.publicTemplate.groupBy({
      by: ['segment'],
      where: { published: true, locale },
      _count: { _all: true },
      orderBy: { segment: 'asc' },
    });
    return rows.map((r) => ({ segment: r.segment, count: r._count._all }));
  }

  /** Detalhe com itens completos (fonte do HTML da página SEO + gerador). */
  async detail(slug: string, locale = DEFAULT_LOCALE) {
    const t = await this.prisma.publicTemplate.findFirst({
      where: { slug, locale, published: true },
    });
    if (!t) return null;
    const items = (Array.isArray(t.items) ? (t.items as unknown as RawItem[]) : []).map((it) => ({
      label: it.label,
      type: it.type,
      critical: it.critical ?? false,
    }));
    return { slug: t.slug, segment: t.segment, title: t.title, description: t.description, items };
  }

  /** Todos os slugs publicados (para o sitemap). */
  async allSlugs(locale = DEFAULT_LOCALE) {
    const rows = await this.prisma.publicTemplate.findMany({
      where: { published: true, locale },
      select: { slug: true, segment: true },
    });
    return rows;
  }

  /**
   * Gera o PDF com marca d'água e contabiliza o uso do dispositivo (RN-K02).
   * Devolve `{ limited: true }` quando o dispositivo já passou de 3/dia — o
   * cliente então oferece criar conta. Contagem incrementada só quando gera.
   */
  async generatePdf(input: {
    title: string;
    segment?: string;
    items: PublicChecklistItem[];
    deviceId: string;
  }): Promise<{ limited: true; limit: number } | { limited: false; pdf: Uint8Array }> {
    const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z');
    const usage = await this.prisma.publicGeneration.findUnique({
      where: { deviceId_day: { deviceId: input.deviceId, day: today } },
    });
    const limit = RN.publicGenerator.freeDownloadsPerDay;
    if ((usage?.count ?? 0) >= limit) {
      return { limited: true, limit };
    }

    const pdf = await buildPublicChecklistPdf({
      title: input.title,
      segment: input.segment,
      items: input.items,
    });
    await this.prisma.publicGeneration.upsert({
      where: { deviceId_day: { deviceId: input.deviceId, day: today } },
      create: { deviceId: input.deviceId, day: today, count: 1 },
      update: { count: { increment: 1 } },
    });
    return { limited: false, pdf };
  }
}
