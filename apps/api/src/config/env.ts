import { z } from 'zod';

/**
 * Validação de ambiente (doc 05 §7 — secrets via env, nunca no repo).
 * A app não sobe com env inválido: falha cedo e explícito.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3333),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  // Storage de objetos (RN-J03). Em dev, driver de disco local (STORAGE_DIR);
  // em produção troca-se por S3 mantendo a mesma interface (StorageService).
  STORAGE_DIR: z.string().default('.storage'),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Ambiente inválido (apps/api):\n${issues}`);
  }
  return parsed.data;
}
