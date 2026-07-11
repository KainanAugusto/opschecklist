'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { TemplateEditor } from '@/components/template-editor';
import { apiFetch } from '@/lib/api';
import { useRequireAuth } from '@/lib/use-require-auth';
import type { ApiItem } from '@/lib/template-model';

export default function NovoModeloPage() {
  const t = useTranslations('editor');
  const router = useRouter();
  const { token, ready } = useRequireAuth();

  if (!ready || !token) return null;

  async function save(payload: { name: string; description?: string; items: ApiItem[] }) {
    const created = await apiFetch<{ id: string }>('/templates', {
      method: 'POST',
      token,
      body: payload,
    });
    router.push(`/modelos/${created.id}`);
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <Link href="/modelos" className="text-sm text-aco hover:underline">
        ← {t('back')}
      </Link>
      <div className="mt-4">
        <TemplateEditor title={t('newTitle')} onSubmit={save} />
      </div>
    </main>
  );
}
