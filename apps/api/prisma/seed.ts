import { PrismaClient, type Prisma } from '@prisma/client';

/**
 * Seed da biblioteca pública (doc 04 §5 — seed separado do de demo).
 * Alimenta o gerador público (RN-K01) e as páginas SEO indexáveis (RN-K03),
 * e serve de origem para importar como template na conta (S02.3).
 *
 * Idempotente (upsert por slug+locale). Cresce até as 25 do lançamento (doc 08 S11).
 */

type SeedItem = {
  label: string;
  type: 'yes_no' | 'choice' | 'number' | 'text' | 'photo';
  critical?: boolean;
  config?: Record<string, unknown>;
};

type SeedTemplate = {
  segment: string;
  slug: string;
  locale: string;
  title: string;
  description: string;
  items: SeedItem[];
  published: boolean;
};

const templates: SeedTemplate[] = [
  {
    segment: 'restaurante',
    slug: 'checklist-abertura-restaurante',
    locale: 'pt-BR',
    title: 'Checklist de abertura de restaurante',
    description:
      'Rotina de abertura para garantir segurança alimentar, equipamentos e salão prontos antes do primeiro cliente.',
    published: true,
    items: [
      { label: 'Luzes e climatização ligadas', type: 'yes_no' },
      {
        label: 'Temperatura da câmara fria (°C)',
        type: 'number',
        critical: true,
        config: { min: -18, max: -14, unit: '°C' },
      },
      {
        label: 'Temperatura do refrigerador (°C)',
        type: 'number',
        critical: true,
        config: { min: 0, max: 5, unit: '°C' },
      },
      { label: 'Higienização das bancadas concluída', type: 'yes_no', critical: true },
      { label: 'Estoque de descartáveis conferido', type: 'yes_no' },
      { label: 'Foto do salão pronto', type: 'photo', config: { cameraOnly: true } },
      { label: 'Observações do turno', type: 'text' },
    ],
  },
  {
    segment: 'restaurante',
    slug: 'restaurant-opening-checklist',
    locale: 'en',
    title: 'Restaurant opening checklist',
    description:
      'Opening routine to ensure food safety, equipment and dining room are ready before the first guest.',
    published: true,
    items: [
      { label: 'Lights and HVAC turned on', type: 'yes_no' },
      {
        label: 'Walk-in freezer temperature (°C)',
        type: 'number',
        critical: true,
        config: { min: -18, max: -14, unit: '°C' },
      },
      {
        label: 'Refrigerator temperature (°C)',
        type: 'number',
        critical: true,
        config: { min: 0, max: 5, unit: '°C' },
      },
      { label: 'Prep surfaces sanitized', type: 'yes_no', critical: true },
      { label: 'Disposable stock checked', type: 'yes_no' },
      { label: 'Photo of ready dining room', type: 'photo', config: { cameraOnly: true } },
      { label: 'Shift notes', type: 'text' },
    ],
  },
  {
    segment: 'restaurante',
    slug: 'checklist-fechamento-cozinha',
    locale: 'pt-BR',
    title: 'Checklist de fechamento de cozinha',
    description:
      'Encerramento de cozinha industrial: limpeza, desligamento de equipamentos e segurança ao fim do turno.',
    published: true,
    items: [
      { label: 'Fogões e fornos desligados', type: 'yes_no', critical: true },
      { label: 'Óleo de fritura filtrado/descartado', type: 'yes_no' },
      { label: 'Piso e ralos higienizados', type: 'yes_no', critical: true },
      { label: 'Lixo retirado', type: 'yes_no' },
      {
        label: 'Situação das câmaras frias',
        type: 'choice',
        config: {
          options: [
            { id: 'ok', label: 'Dentro da faixa', fails: false },
            { id: 'alerta', label: 'Fora da faixa', fails: true },
          ],
        },
      },
      { label: 'Foto da cozinha limpa', type: 'photo' },
    ],
  },
  {
    segment: 'hotel',
    slug: 'checklist-housekeeping-hotel',
    locale: 'pt-BR',
    title: 'Checklist de housekeeping de hotel',
    description:
      'Limpeza e preparação de quarto (housekeeping) com padrão de qualidade e reposição de amenidades.',
    published: true,
    items: [
      { label: 'Roupa de cama trocada', type: 'yes_no', critical: true },
      { label: 'Banheiro higienizado e seco', type: 'yes_no', critical: true },
      { label: 'Amenidades repostas', type: 'yes_no' },
      { label: 'Frigobar conferido', type: 'yes_no' },
      { label: 'Foto do quarto pronto', type: 'photo', config: { cameraOnly: true } },
      { label: 'Observações', type: 'text' },
    ],
  },
  {
    segment: 'hotel',
    slug: 'hotel-housekeeping-checklist',
    locale: 'en',
    title: 'Hotel housekeeping checklist',
    description: 'Room cleaning and turndown with quality standard and amenity restock.',
    published: true,
    items: [
      { label: 'Bed linen changed', type: 'yes_no', critical: true },
      { label: 'Bathroom sanitized and dry', type: 'yes_no', critical: true },
      { label: 'Amenities restocked', type: 'yes_no' },
      { label: 'Minibar checked', type: 'yes_no' },
      { label: 'Photo of ready room', type: 'photo', config: { cameraOnly: true } },
      { label: 'Notes', type: 'text' },
    ],
  },
  {
    segment: 'clinica',
    slug: 'checklist-limpeza-consultorio',
    locale: 'pt-BR',
    title: 'Checklist de limpeza e desinfecção de consultório',
    description:
      'Desinfecção de superfícies e preparo de sala clínica entre atendimentos, com evidência.',
    published: true,
    items: [
      { label: 'Superfícies desinfetadas', type: 'yes_no', critical: true },
      { label: 'Materiais perfurocortantes descartados corretamente', type: 'yes_no', critical: true },
      { label: 'Insumos repostos', type: 'yes_no' },
      { label: 'Foto da sala pronta', type: 'photo' },
      { label: 'Observações', type: 'text' },
    ],
  },
];

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    for (const t of templates) {
      await prisma.publicTemplate.upsert({
        where: { slug_locale: { slug: t.slug, locale: t.locale } },
        update: {
          segment: t.segment,
          title: t.title,
          description: t.description,
          items: t.items as unknown as Prisma.InputJsonValue,
          published: t.published,
        },
        create: {
          segment: t.segment,
          slug: t.slug,
          locale: t.locale,
          title: t.title,
          description: t.description,
          items: t.items as unknown as Prisma.InputJsonValue,
          published: t.published,
        },
      });
    }
    console.log(`Seed OK — ${templates.length} templates públicos.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
