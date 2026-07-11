# Contribuindo — OpsChecklist

Convenções do repositório (doc 05 §9). Fundador solo, trunk-based com PRs curtos.

## Fluxo

- **Trunk-based:** branch curta a partir de `main`, PR pequeno, merge rápido. Nada de branches de vida longa.
- **Conventional Commits:** `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `build:`, `ci:`. Escopo opcional: `feat(sync): ...`.
- **CI verde obrigatório** antes do merge: `lint`, `typecheck`, `test`, `build` (`.github/workflows/ci.yml`).

## Comandos

```bash
pnpm install                 # instala o workspace
pnpm infra:up                # sobe Postgres + Redis + Mailpit (docker-compose.dev.yml)
pnpm db:migrate              # aplica migrations (apps/api)
pnpm db:seed                 # popula a biblioteca pública
pnpm dev                     # sobe api (:3333) e web (:3000) via turbo
pnpm build | lint | typecheck | test   # tudo via turbo
```

Copie `apps/api/.env.example` para `apps/api/.env` antes de rodar a API.

## Definition of Done (doc 08 §3)

Código + testes das RNs citadas + i18n PT/EN + estados offline/erro/vazio (doc 07 §5)
quando UI + migration reversível + zero regressão na suíte.

## Estrutura

```
apps/api    NestJS — REST, workers, webhooks (doc 05 §3)
apps/web    Next.js 15 — PWA + site público (doc 05 §4)
packages/shared   Zod + regras puras (fonte da verdade das formas JSONB)
packages/ui       Design system (doc 07)
packages/config   ESLint/tsconfig compartilhados
```
