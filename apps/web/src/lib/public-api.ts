const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3333/v1';

/**
 * GET público (sem token) usado por Server Components das páginas SEO (E09).
 * `no-store` evita depender da API no `next build` (renderiza sob demanda) e
 * mantém o conteúdo sempre fresco para os crawlers.
 */
export async function publicGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`public GET ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

export const WEB_ORIGIN = process.env.NEXT_PUBLIC_WEB_ORIGIN ?? 'http://localhost:3000';
export const PUBLIC_API_BASE = BASE;
