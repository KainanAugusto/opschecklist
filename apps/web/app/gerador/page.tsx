'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Folha, PillStatus } from '@opsck/ui';
import { apiFetch } from '@/lib/api';
import { PUBLIC_API_BASE } from '@/lib/public-api';
import { SelectField, TextField } from '@/components/form';

interface SegmentRow {
  segment: string;
  count: number;
}
interface TemplateRow {
  slug: string;
  segment: string;
  title: string;
  description: string;
  itemCount: number;
}
interface DetailItem {
  label: string;
  type: string;
  critical: boolean;
}
interface Detail {
  slug: string;
  segment: string;
  title: string;
  description: string;
  items: DetailItem[];
}

const DEVICE_KEY = 'opsck_device';
const FUNNEL_KEY = 'opsck_funnel';

function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export default function GeradorPage() {
  const t = useTranslations('generator');
  const router = useRouter();

  const [segment, setSegment] = useState('');
  const [slug, setSlug] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [items, setItems] = useState<DetailItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [limited, setLimited] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const segmentsQ = useQuery({
    queryKey: ['pub-segments'],
    queryFn: () => apiFetch<{ data: SegmentRow[] }>('/public/segments'),
  });
  const templatesQ = useQuery({
    queryKey: ['pub-templates', segment],
    queryFn: () =>
      apiFetch<{ data: TemplateRow[] }>(
        `/public/templates${segment ? `?segment=${encodeURIComponent(segment)}` : ''}`,
      ),
  });
  const detailQ = useQuery({
    queryKey: ['pub-detail', slug],
    enabled: !!slug,
    queryFn: () => apiFetch<Detail>(`/public/templates/${slug}`),
  });

  // Ao carregar um modelo, popula o rascunho editável.
  useEffect(() => {
    if (detailQ.data) {
      setTitle(detailQ.data.title);
      setItems(detailQ.data.items);
    }
  }, [detailQ.data]);

  const canDownload = useMemo(() => title.trim() && items.length > 0, [title, items]);

  async function download() {
    setBusy(true);
    setError(null);
    setLimited(false);
    try {
      const res = await fetch(`${PUBLIC_API_BASE}/public/generate-pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          segment: detailQ.data?.segment,
          items: items.map((i) => ({ label: i.label, type: i.type, critical: i.critical })),
          deviceId: getDeviceId(),
        }),
      });
      if (res.status === 402) {
        setLimited(true);
        stashFunnel();
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slugify(title)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError(t('loadError'));
    } finally {
      setBusy(false);
    }
  }

  function stashFunnel() {
    localStorage.setItem(
      FUNNEL_KEY,
      JSON.stringify({
        title,
        items: items.map((i) => ({ label: i.label, type: i.type, critical: i.critical })),
      }),
    );
  }

  function goCreateAccount() {
    stashFunnel();
    router.push('/criar-conta');
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-aco">OpsChecklist</p>
      <h1 className="mt-2 font-display text-4xl font-black uppercase leading-tight tracking-tight text-tinta">
        {t('title')}
      </h1>
      <p className="mt-2 max-w-prose text-lg text-tinta/80">{t('subtitle')}</p>

      {/* Escolha do modelo. */}
      <Folha className="mt-8 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label={t('chooseSegment')}
            value={segment}
            onChange={(e) => {
              setSegment(e.target.value);
              setSlug(null);
            }}
          >
            <option value="">{t('allSegments')}</option>
            {segmentsQ.data?.data.map((s) => (
              <option key={s.segment} value={s.segment}>
                {s.segment}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={t('chooseModel')}
            value={slug ?? ''}
            onChange={(e) => setSlug(e.target.value || null)}
          >
            <option value="">—</option>
            {templatesQ.data?.data.map((tpl) => (
              <option key={tpl.slug} value={tpl.slug}>
                {tpl.title}
              </option>
            ))}
          </SelectField>
        </div>
        {templatesQ.data?.data.length === 0 ? (
          <p className="mt-2 text-sm text-aco">{t('empty')}</p>
        ) : null}
      </Folha>

      {/* Edição + download. */}
      {slug && detailQ.data ? (
        <Folha className="mt-6 p-5">
          <TextField
            label={t('titleLabel')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <p className="mb-2 mt-4 font-mono text-xs uppercase tracking-wide text-aco">
            {t('itemsLabel')}
          </p>
          <ul className="space-y-2">
            {items.map((it, i) => (
              <li
                key={i}
                className="flex items-center justify-between gap-2 rounded-folha border border-aco/20 p-3"
              >
                <span className="text-tinta">
                  {it.label}
                  {it.critical ? (
                    <span className="ml-2 text-xs uppercase text-reprova">{t('critical')}</span>
                  ) : null}
                </span>
                <button
                  onClick={() => setItems((xs) => xs.filter((_, idx) => idx !== i))}
                  className="text-xs text-aco hover:text-reprova"
                >
                  {t('removeItem')}
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              onClick={download}
              disabled={busy || !canDownload}
              className="rounded-folha bg-conforme px-5 py-3 font-medium text-loza shadow-folha hover:opacity-90 disabled:opacity-60"
            >
              {busy ? t('downloading') : t('download')}
            </button>
            <span className="text-xs text-aco">{t('watermarkNote')}</span>
          </div>
          {error ? <p className="mt-3 text-sm text-reprova">{error}</p> : null}
        </Folha>
      ) : (
        <p className="mt-6 text-sm text-aco">{t('pickFirst')}</p>
      )}

      {/* Limite atingido (RN-K02) → conversão. */}
      {limited ? (
        <Folha className="mt-6 border-l-4 border-janela p-5">
          <PillStatus tone="janela">3 / 3</PillStatus>
          <h2 className="mt-2 font-display text-lg font-bold uppercase tracking-wide text-tinta">
            {t('limitTitle')}
          </h2>
          <p className="mt-1 text-sm text-aco">{t('limitHint')}</p>
          <button
            onClick={goCreateAccount}
            className="mt-4 rounded-folha bg-conforme px-5 py-3 font-medium text-loza shadow-folha hover:opacity-90"
          >
            {t('createAccount')}
          </button>
        </Folha>
      ) : (
        <div className="mt-8 flex flex-wrap gap-3">
          <button
            onClick={goCreateAccount}
            className="rounded-folha bg-tinta px-5 py-3 font-medium text-loza hover:opacity-90"
          >
            {t('createAccount')}
          </button>
          <Link
            href="/checklists"
            className="rounded-folha border border-aco/30 px-5 py-3 font-medium text-tinta hover:bg-loza"
          >
            {t('orBrowse')}
          </Link>
        </div>
      )}
    </main>
  );
}

const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'checklist';
