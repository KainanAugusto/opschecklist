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
  // Billing (E08, RN-I). Opcionais: sem chave, checkout/portal ficam desligados
  // e devolvem `billing_not_configured`; o resto (limites, trial, ciclo de vida)
  // funciona normalmente. Segredos via env (doc 05 §7), nunca no repo.
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_STARTER: z.string().optional(),
  STRIPE_PRICE_PRO: z.string().optional(),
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
