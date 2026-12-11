'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api';

/**
 * Sino de notificações (S07.2). Mostra o número de não lidas e leva à central.
 * Faz polling leve (30s) — a central é a fonte da verdade; o push é o empurrão.
 */
export function NotificationBell({ token }: { token: string | null }) {
  const t = useTranslations('nav');
  const q = useQuery({
    queryKey: ['notifications-unread'],
    enabled: !!token,
    refetchInterval: 30_000,
    queryFn: () => apiFetch<{ count: number }>('/notifications/unread-count', { token }),
  });
  const count = q.data?.count ?? 0;

  return (
    <Link
      href="/notificacoes"
      aria-label={t('notifications')}
      className="relative rounded-folha border border-aco/30 px-3 py-1.5 text-sm text-tinta hover:bg-loza"
    >
      🔔
      {count > 0 ? (
        <span className="absolute -right-1.5 -top-1.5 min-w-[18px] rounded-pill bg-reprova px-1 text-center text-[11px] font-bold leading-[18px] text-loza">
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </Link>
  );
}
