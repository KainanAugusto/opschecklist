'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from './session';

/** Redireciona para /entrar quando não há sessão (após hidratar). */
export function useRequireAuth() {
  const { token, ready } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (ready && !token) router.replace('/entrar');
  }, [ready, token, router]);
  return { token, ready };
}
