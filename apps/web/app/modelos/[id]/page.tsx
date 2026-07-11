'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { TemplateEditor } from '@/components/template-editor';
import { TemplatePublish } from '@/components/template-publish';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';
import { fromApiItem, type ApiItem, type ItemType } from '@/lib/template-model';

interface TemplateDetail {
  id: string;
  currentVersion: {
    name: string;
    description: string | null;
    items: Array<{ type: ItemType; label: string; critical: boolean; config: unknown }>;
  } | null;
  publications: Array<{ unitId: string; sectorId: string | null }>;
}

export default function EditarModeloPage() {
  const t = useTranslations('editor');
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { token, ready } = useRequireAuth();

  const q = useQuery({
    queryKey: ['template', id],
    enabled: ready && !!token && !!id,
    queryFn: () => apiFetch<TemplateDetail>(`/templates/${id}`, { token }),
  });

  async function save(payload: { name: string; description?: string; items: ApiItem[] }) {
    await apiFetch(`/templates/${id}/versions`, { method: 'POST', token, body: payload });
    router.push('/modelos');
  }

  if (!ready || q.isLoading) return <p className="p-8 text-aco">{t('back')}…</p>;
  if (!token) return null;
  if (q.isError || !q.data?.currentVersion) {
    return <p className="p-8 text-reprova">{t('saveError')}</p>;
  }

  const cv = q.data.currentVersion;
  const initial = {
    name: cv.name,
    description: cv.description ?? '',
    items: cv.items.map(fromApiItem),
  };

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <Link href="/modelos" className="text-sm text-aco hover:underline">
        ← {t('back')}
      </Link>
      <div className="mt-4">
        <TemplateEditor title={t('editTitle')} initial={initial} onSubmit={save} />
      </div>
      <TemplatePublish
        templateId={id}
        token={token}
        initialUnitIds={[...new Set(q.data.publications.map((p) => p.unitId))]}
      />
    </main>
  );
}
