import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Testes de integração (doc 05 §9) exigem Postgres — carrega .env via setup.
    setupFiles: ['./test/setup.ts'],
    include: ['src/**/*.spec.ts', 'src/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    // Sem paralelismo entre arquivos: compartilham o mesmo Postgres de dev.
    fileParallelism: false,
  },
});
