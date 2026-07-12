import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import { PublicService } from './public.service';
import type { PrismaService } from '../../common/prisma/prisma.service';

/**
 * Conteúdo público e funil (E09, RN-K) contra o Postgres real: biblioteca por
 * segmento (RN-K03), detalhe por slug, gerador de PDF com marca d'água (RN-K01)
 * e o limite de 3 downloads/dia por dispositivo (RN-K02).
 */

const prisma = new PrismaClient();
const service = new PublicService(prisma as unknown as PrismaService);

const SEG = `teste-${uuidv7().slice(0, 6)}`;
const slug = `checklist-teste-${uuidv7().slice(0, 8)}`;
const deviceId = `dev-${uuidv7()}`;

beforeAll(async () => {
  await prisma.publicTemplate.create({
    data: {
      segment: SEG,
      slug,
      locale: 'pt-BR',
      title: 'Checklist de Teste',
      description: 'Modelo para o teste do gerador público.',
      published: true,
      items: [
        { label: 'Item A', type: 'yes_no' },
        { label: 'Temperatura', type: 'number', critical: true, config: { unit: '°C' } },
        { label: 'Observações', type: 'text' },
      ],
    },
  });
  // Um não publicado no mesmo segmento — não deve aparecer.
  await prisma.publicTemplate.create({
    data: {
      segment: SEG,
      slug: `${slug}-draft`,
      locale: 'pt-BR',
      title: 'Rascunho',
      description: 'x',
      published: false,
      items: [],
    },
  });
});

afterAll(async () => {
  await prisma.publicGeneration.deleteMany({ where: { deviceId } });
  await prisma.publicTemplate.deleteMany({ where: { segment: SEG } });
  await prisma.$disconnect();
});

describe('biblioteca (RN-K03)', () => {
  it('lista só publicados do segmento', async () => {
    const rows = await service.list(SEG, 'pt-BR');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.slug).toBe(slug);
    expect(rows[0]!.itemCount).toBe(3);
  });

  it('detalhe traz os itens completos', async () => {
    const t = await service.detail(slug, 'pt-BR');
    expect(t).not.toBeNull();
    expect(t!.title).toBe('Checklist de Teste');
    expect(t!.items).toHaveLength(3);
    expect(t!.items[1]).toMatchObject({ label: 'Temperatura', type: 'number', critical: true });

    expect(await service.detail('inexistente', 'pt-BR')).toBeNull();
  });

  it('segmentos agrupa os publicados', async () => {
    const segs = await service.segments('pt-BR');
    const mine = segs.find((s) => s.segment === SEG);
    expect(mine?.count).toBe(1);
  });
});

describe('gerador de PDF (RN-K01) + limite por dispositivo (RN-K02)', () => {
  const items = [{ label: 'Passo 1', type: 'yes_no' as const }];

  it('gera PDF de verdade e conta o uso', async () => {
    const r = await service.generatePdf({ title: 'Meu checklist', items, deviceId });
    expect(r.limited).toBe(false);
    if (!r.limited) {
      expect(Buffer.from(r.pdf).subarray(0, 4).toString('latin1')).toBe('%PDF');
    }
  });

  it('bloqueia após 3 downloads no mesmo dia (exige conta)', async () => {
    // Já houve 1 acima; mais 2 completam o teto de 3.
    await service.generatePdf({ title: 'x', items, deviceId });
    await service.generatePdf({ title: 'x', items, deviceId });
    // 4ª tentativa → limitado.
    const r = await service.generatePdf({ title: 'x', items, deviceId });
    expect(r.limited).toBe(true);
    if (r.limited) expect(r.limit).toBe(3);
  });
});
