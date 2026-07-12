const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3333/v1';

/** URL de uma evidência (assinatura/foto) servida pela API (RN-E04/E09). */
export function fileUrl(key: string): string {
  return `${BASE}/files/${key}`;
}

export interface Problem {
  type?: string;
  title?: string;
  detail?: string;
}

/** Erro de API em problem+json (doc 06 §1). */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem: Problem,
  ) {
    super(problem.title ?? `HTTP ${status}`);
    this.name = 'ApiError';
  }
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
}

/** Cliente REST tipado. Access token via Bearer; refresh fica no cookie httpOnly. */
export async function apiFetch<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body != null ? JSON.stringify(opts.body) : undefined,
    credentials: 'include',
  });

  if (!res.ok) {
    let problem: Problem = {};
    try {
      problem = (await res.json()) as Problem;
    } catch {
      // resposta sem corpo JSON
    }
    throw new ApiError(res.status, problem);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Baixa um binário autenticado (ex.: PDF de relatório, S06.3) e dispara o save. */
export async function downloadFile(
  path: string,
  token: string | null,
  filename: string,
): Promise<void> {
  const res = await fetch(`${BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
  });
  if (!res.ok) throw new ApiError(res.status, {});
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
