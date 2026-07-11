import base from '@opsck/config/eslint/base';

export default [
  ...base,
  {
    ignores: ['dist/**', 'prisma/generated/**'],
  },
  {
    // NestJS usa os tipos das classes injetadas em metadados de DI em runtime;
    // convertê-los em `import type` quebra a injeção de dependência.
    rules: {
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },
];
