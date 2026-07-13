import { createHash } from 'node:crypto';
import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';

/**
 * Geração de PDF de auditoria (S06.3) com pdf-lib — sem headless browser (NFR-10).
 * Todo relatório carrega a identidade da organização, o conteúdo (respostas,
 * fotos, assinatura) e um **hash SHA-256 verificável no rodapé** (NFR-07). O hash
 * cobre uma serialização canônica do conteúdo — reproduzível a partir dos mesmos
 * dados, independente de metadados do PDF.
 */

// Paleta do design system (doc 07 §2) em rgb 0..1 — valores "tema claro"
// (o PDF é papel branco): todos legíveis como texto sobre branco (WCAG AA).
const GREEN = rgb(0.078, 0.42, 0.243); // #146B3E conforme
const INK = rgb(0.094, 0.157, 0.188); // #182830 tinta
const STEEL = rgb(0.353, 0.431, 0.475); // #5A6E79 aço
const RED = rgb(0.698, 0.192, 0.133); // #B23122 reprova
const AMBER = rgb(0.561, 0.384, 0.0); // #8F6200 janela (âmbar-ocre legível)

const PAGE = { w: 595.28, h: 841.89 }; // A4 em pt
const MARGIN = 48;
const BOTTOM = 64; // espaço reservado ao rodapé (hash)

export interface PdfImageInput {
  bytes: Buffer;
  /** 'png' | 'jpg' | 'jpeg' | 'webp' … (webp não é embutível e é ignorado). */
  ext: string;
}

export interface ExecutionPdfItem {
  position: number;
  label: string;
  critical: boolean;
  result: string | null; // pass | fail | na | null
  valueText: string;
  note: string | null;
  photos: PdfImageInput[];
}

export interface ExecutionPdfData {
  orgName: string;
  unitName: string;
  templateName: string;
  occurrenceLabel: string | null;
  status: string;
  isAdhoc: boolean;
  completedBy: string | null;
  completedAt: string | null;
  lateSync: boolean;
  signature: PdfImageInput | null;
  items: ExecutionPdfItem[];
  generatedAt: string;
}

export interface HistoryPdfRow {
  unitName: string;
  templateName: string;
  occurrenceLabel: string | null;
  status: string;
  conformity: number | null;
  scheduledDate: string;
}

export interface HistoryPdfData {
  orgName: string;
  period: { from: string; to: string };
  rows: HistoryPdfRow[];
  generatedAt: string;
}

export interface GeneratedPdf {
  bytes: Uint8Array;
  contentHash: string;
}

/** Contexto de escrita: página corrente + cursor vertical, com paginação. */
class Cursor {
  page: PDFPage;
  y: number;
  constructor(
    private readonly doc: PDFDocument,
    private readonly font: PDFFont,
    private readonly bold: PDFFont,
    private readonly hash: string,
  ) {
    this.page = this.newPage();
    this.y = PAGE.h - MARGIN;
  }

  private newPage(): PDFPage {
    return this.doc.addPage([PAGE.w, PAGE.h]);
  }

  /** Garante `need` pt de espaço; quebra de página quando falta. */
  ensure(need: number): void {
    if (this.y - need < BOTTOM) {
      this.stampFooter();
      this.page = this.newPage();
      this.y = PAGE.h - MARGIN;
    }
  }

  text(
    text: string,
    opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; indent?: number } = {},
  ): void {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    const maxWidth = PAGE.w - MARGIN * 2 - (opts.indent ?? 0);
    for (const line of wrap(text, font, size, maxWidth)) {
      this.ensure(size + 4);
      this.page.drawText(line, {
        x: MARGIN + (opts.indent ?? 0),
        y: this.y,
        size,
        font,
        color: opts.color ?? INK,
      });
      this.y -= size + 4;
    }
  }

  gap(pt = 8): void {
    this.y -= pt;
  }

  rule(): void {
    this.ensure(10);
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: PAGE.w - MARGIN, y: this.y },
      thickness: 0.5,
      color: STEEL,
    });
    this.y -= 10;
  }

  image(img: PDFImage, maxW: number, maxH: number): void {
    const scaled = img.scaleToFit(maxW, maxH);
    this.ensure(scaled.height + 8);
    this.page.drawImage(img, {
      x: MARGIN,
      y: this.y - scaled.height,
      width: scaled.width,
      height: scaled.height,
    });
    this.y -= scaled.height + 8;
  }

  /** Carimba o hash de integridade em todas as páginas (NFR-07). */
  stampFooter(): void {
    const label = `SHA-256 · ${this.hash}`;
    this.page.drawLine({
      start: { x: MARGIN, y: BOTTOM - 14 },
      end: { x: PAGE.w - MARGIN, y: BOTTOM - 14 },
      thickness: 0.5,
      color: STEEL,
    });
    this.page.drawText('OpsChecklist · registro com prova de execução', {
      x: MARGIN,
      y: BOTTOM - 28,
      size: 7,
      font: this.font,
      color: STEEL,
    });
    this.page.drawText(label, {
      x: MARGIN,
      y: BOTTOM - 40,
      size: 7,
      font: this.font,
      color: STEEL,
    });
  }
}

const resultColor = (result: string | null) =>
  result === 'pass' ? GREEN : result === 'fail' ? RED : result === 'na' ? STEEL : STEEL;

const resultLabel = (result: string | null) =>
  result === 'pass'
    ? 'CONFORME'
    : result === 'fail'
      ? 'REPROVADO'
      : result === 'na'
        ? 'N/A'
        : 'SEM RESPOSTA';

/** PDF de uma execução individual (registro imutável, S06.2/S06.3). */
export async function buildExecutionPdf(data: ExecutionPdfData): Promise<GeneratedPdf> {
  const contentHash = hashExecution(data);
  const doc = await PDFDocument.create();
  doc.setTitle(`${data.templateName} — ${data.unitName}`);
  doc.setProducer('OpsChecklist');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const cur = new Cursor(doc, font, bold, contentHash);

  // Cabeçalho: identidade da organização (RN-J03).
  cur.text(data.orgName.toUpperCase(), { size: 16, bold: true, color: GREEN });
  cur.text(`${data.unitName} · Registro de execução`, { size: 10, color: STEEL });
  cur.gap(6);
  cur.text(data.templateName, { size: 14, bold: true });
  const meta = [
    data.occurrenceLabel,
    data.isAdhoc ? 'avulsa' : null,
    statusLabel(data.status),
    data.lateSync ? 'sync tardio' : null,
  ]
    .filter(Boolean)
    .join(' · ');
  if (meta) cur.text(meta, { size: 9, color: STEEL });
  if (data.completedBy && data.completedAt) {
    cur.text(`Assinado por ${data.completedBy} em ${data.completedAt}`, { size: 9, color: STEEL });
  }
  cur.gap(4);
  cur.rule();

  // Itens + respostas + evidências.
  for (const item of data.items) {
    cur.gap(4);
    cur.text(`${item.position}. ${item.label}${item.critical ? '  [CRÍTICO]' : ''}`, {
      size: 11,
      bold: true,
    });
    cur.text(resultLabel(item.result), {
      size: 9,
      bold: true,
      color: resultColor(item.result),
      indent: 8,
    });
    if (item.valueText) cur.text(item.valueText, { size: 10, indent: 8 });
    if (item.note) cur.text(`Obs.: ${item.note}`, { size: 9, color: STEEL, indent: 8 });
    for (const photo of item.photos) {
      const img = await tryEmbed(doc, photo);
      if (img) cur.image(img, 220, 220);
    }
  }

  // Assinatura do executor (RN-E04).
  if (data.signature) {
    cur.gap(6);
    cur.rule();
    cur.text('Assinatura do executor', { size: 9, bold: true, color: STEEL });
    const sig = await tryEmbed(doc, data.signature);
    if (sig) cur.image(sig, 240, 100);
  }

  cur.stampFooter();
  const bytes = await doc.save();
  return { bytes, contentHash };
}

/** PDF de histórico do período (tabela resumida, S06.3). */
export async function buildHistoryPdf(data: HistoryPdfData): Promise<GeneratedPdf> {
  const contentHash = hashHistory(data);
  const doc = await PDFDocument.create();
  doc.setTitle(`Histórico ${data.period.from}–${data.period.to}`);
  doc.setProducer('OpsChecklist');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const cur = new Cursor(doc, font, bold, contentHash);

  cur.text(data.orgName.toUpperCase(), { size: 16, bold: true, color: GREEN });
  cur.text(`Histórico de execuções · ${data.period.from} a ${data.period.to}`, {
    size: 10,
    color: STEEL,
  });
  cur.text(`${data.rows.length} execuções`, { size: 9, color: STEEL });
  cur.gap(4);
  cur.rule();

  for (const row of data.rows) {
    cur.gap(2);
    const conf = row.conformity === null ? '—' : `${Math.round(row.conformity * 100)}%`;
    cur.text(`${row.scheduledDate} · ${row.unitName} · ${row.templateName}`, {
      size: 9,
      bold: true,
    });
    const tone = row.status === 'missed' ? RED : row.status === 'completed_late' ? AMBER : GREEN;
    cur.text(
      `${statusLabel(row.status)} · conformidade ${conf}${row.occurrenceLabel ? ` · ${row.occurrenceLabel}` : ''}`,
      {
        size: 8,
        color: tone,
        indent: 8,
      },
    );
  }

  cur.stampFooter();
  const bytes = await doc.save();
  return { bytes, contentHash };
}

export interface PublicChecklistItem {
  label: string;
  type: string;
  critical?: boolean;
}
export interface PublicChecklistData {
  title: string;
  segment?: string;
  items: PublicChecklistItem[];
}

/**
 * PDF do gerador público (E09/S09.1, RN-K01): checklist imprimível com **marca
 * d'água discreta** do OpsChecklist. Sem hash (não é registro de auditoria) — é
 * material de funil; a marca d'água só sai criando conta (RN-K02).
 */
export async function buildPublicChecklistPdf(data: PublicChecklistData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(data.title);
  doc.setProducer('OpsChecklist');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage([PAGE.w, PAGE.h]);
  watermark(page, bold);
  let y = PAGE.h - MARGIN;

  const write = (
    text: string,
    opts: { size: number; font: PDFFont; color: ReturnType<typeof rgb>; indent?: number },
  ) => {
    const maxW = PAGE.w - MARGIN * 2 - (opts.indent ?? 0);
    for (const line of wrap(text, opts.font, opts.size, maxW)) {
      if (y < BOTTOM + 24) {
        publicFooter(page, font);
        page = doc.addPage([PAGE.w, PAGE.h]);
        watermark(page, bold);
        y = PAGE.h - MARGIN;
      }
      page.drawText(line, {
        x: MARGIN + (opts.indent ?? 0),
        y,
        size: opts.size,
        font: opts.font,
        color: opts.color,
      });
      y -= opts.size + 5;
    }
  };

  write('OPSCHECKLIST', { size: 11, font: bold, color: GREEN });
  y -= 4;
  write(data.title, { size: 20, font: bold, color: INK });
  if (data.segment) write(data.segment.toUpperCase(), { size: 9, font, color: STEEL });
  y -= 6;
  page.drawLine({
    start: { x: MARGIN, y },
    end: { x: PAGE.w - MARGIN, y },
    thickness: 0.5,
    color: STEEL,
  });
  y -= 18;

  for (const it of data.items) {
    if (y < BOTTOM + 40) {
      publicFooter(page, font);
      page = doc.addPage([PAGE.w, PAGE.h]);
      watermark(page, bold);
      y = PAGE.h - MARGIN;
    }
    page.drawRectangle({
      x: MARGIN,
      y: y - 9,
      width: 12,
      height: 12,
      borderColor: STEEL,
      borderWidth: 1,
    });
    write(`${it.label}${it.critical ? '  [CRÍTICO]' : ''}`, {
      size: 12,
      font,
      color: INK,
      indent: 22,
    });
    write(typeHint(it.type), { size: 8, font, color: STEEL, indent: 22 });
    y -= 6;
  }

  publicFooter(page, font);
  return doc.save();
}

// — helpers —

/** Marca d'água diagonal discreta (RN-K01). */
function watermark(page: PDFPage, font: PDFFont): void {
  const light = rgb(0.85, 0.88, 0.87);
  for (let i = -1; i < 4; i++) {
    page.drawText('OpsChecklist', {
      x: 40,
      y: 120 + i * 200,
      size: 42,
      font,
      color: light,
      rotate: degrees(35),
      opacity: 0.35,
    });
  }
}

function publicFooter(page: PDFPage, font: PDFFont): void {
  page.drawLine({
    start: { x: MARGIN, y: BOTTOM - 14 },
    end: { x: PAGE.w - MARGIN, y: BOTTOM - 14 },
    thickness: 0.5,
    color: STEEL,
  });
  page.drawText(
    'Gerado com OpsChecklist — crie sua conta grátis para remover a marca e salvar em opschecklist.com',
    {
      x: MARGIN,
      y: BOTTOM - 28,
      size: 7,
      font,
      color: STEEL,
    },
  );
}

const typeHint = (type: string): string =>
  ({
    yes_no: 'Sim  /  Nao',
    number: 'Valor: __________',
    choice: 'Selecione uma opcao',
    text: 'Anotacao: __________________________',
    photo: 'Evidencia: foto',
  })[type] ?? '';

async function tryEmbed(doc: PDFDocument, input: PdfImageInput): Promise<PDFImage | null> {
  const ext = input.ext.toLowerCase();
  try {
    if (ext === 'png') return await doc.embedPng(input.bytes);
    if (ext === 'jpg' || ext === 'jpeg') return await doc.embedJpg(input.bytes);
    return null; // webp e outros não são embutíveis por pdf-lib
  } catch {
    return null; // bytes corrompidos: não derruba o relatório
  }
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const probe = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(sanitize(probe), size) > maxWidth && line) {
      lines.push(sanitize(line));
      line = word;
    } else {
      line = probe;
    }
  }
  if (line) lines.push(sanitize(line));
  return lines;
}

/** StandardFonts (WinAnsi) não cobrem todo Unicode; troca o indevido por '?'. */
function sanitize(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[^\x00-\xFF]/g, '?');
}

const statusLabel = (s: string): string =>
  ({
    scheduled: 'agendada',
    available: 'disponível',
    in_progress: 'em andamento',
    overdue: 'atrasada',
    completed: 'concluída',
    completed_late: 'concluída com atraso',
    missed: 'perdida',
  })[s] ?? s;

function hashExecution(data: ExecutionPdfData): string {
  const canonical = {
    org: data.orgName,
    unit: data.unitName,
    template: data.templateName,
    occurrence: data.occurrenceLabel,
    status: data.status,
    completedBy: data.completedBy,
    completedAt: data.completedAt,
    lateSync: data.lateSync,
    items: data.items.map((i) => ({
      position: i.position,
      label: i.label,
      critical: i.critical,
      result: i.result,
      value: i.valueText,
      note: i.note,
      photos: i.photos.map((p) => createHash('sha256').update(p.bytes).digest('hex')),
    })),
    signature: data.signature
      ? createHash('sha256').update(data.signature.bytes).digest('hex')
      : null,
  };
  return sha256Json(canonical);
}

function hashHistory(data: HistoryPdfData): string {
  return sha256Json({
    org: data.orgName,
    period: data.period,
    rows: data.rows.map((r) => ({
      unit: r.unitName,
      template: r.templateName,
      occurrence: r.occurrenceLabel,
      status: r.status,
      conformity: r.conformity,
      date: r.scheduledDate,
    })),
  });
}

const sha256Json = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
