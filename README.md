> 🇧🇷 [Leia em português](README.pt-BR.md)

# OpsChecklist

**Offline-first checklists for businesses that run the same procedures every shift** (restaurants, hotels, clinics, auto shops, factories). It replaces the paper checklist with a traceable record: who did what, when, with photo evidence, and what failed.

- **Live demo:** https://kainan.site/portfolio/opschecklist/
- **Case study:** https://kainan.site/projects/opschecklist

![OpsChecklist screenshot](docs/screenshot.webp)

> **Status: in progress.** The API, the operator UI, offline sync and tests are implemented. The public demo is a showcase, not a production SaaS deployment. The product was chosen on 2026-07-10 after comparing 10 candidate ideas (see doc 00).

## What it does

- Operators fill out checklists on a phone or tablet, with or without a connection. Answers are queued locally and synced later.
- Each completed run records who did it, when, photo evidence, and which items failed.
- The thesis: every shift at restaurants, hotels and factories runs on paper checklists nobody audits. An offline-first PWA at US$29–49/month makes that traceable, and once it is in place it becomes the company's operational record, so customers have little reason to cancel.

## Engineering highlights

- **Offline-first PWA, Web + Android.** iOS is deliberately out of scope for the MVP. Dropping it unlocks the full Chrome/Android PWA stack (Background Sync, Web Push) from a single codebase with no app store review. The trade-off analysis is in [doc 10](docs/10-estrategia-plataforma.md).
- **Idempotent sync with a custom mutation queue.** Every client write is a mutation with a client-generated UUID, stored in IndexedDB and flushed in order. Replaying the same mutation returns the original result instead of applying it again, so network retries never create duplicates. A CRDT or a hosted sync service was rejected: the domain is mostly append-only with rare conflicts, and a paid sync service would break the zero-cost goal.
- **Five conflict scenarios defined and testable**, such as two operators completing the same run offline, or a run expiring while the operator was offline ([doc 05 §6](docs/05-arquitetura.md)).
- **Admin features are never offline.** Templates, schedules, users and billing stay online-only, which cuts most of the conflict surface.
- **No paid third-party APIs** beyond infrastructure and Stripe.
- **Public demo built on the real sync code.** The `/demo` route lets you answer a checklist, finish it with a signature, reload the page, sync, and resend the confirmation without duplicating IDs. It uses the same `SyncQueue` as the operator app, with IndexedDB in a separate database (`opsck-public-live-v2`). An isolated public API confirms and stores answers in SQLite, with per-visitor sessions and idempotent resends. The signature stays on the device.

## Tech stack

Next.js 15 (App Router, PWA) · NestJS · PostgreSQL + Prisma · Redis + BullMQ · S3 (photos) · Stripe · Web Push (VAPID) · Turborepo/pnpm

## Architecture

pnpm monorepo managed with Turborepo:

```
apps/api          NestJS — REST, workers, webhooks (doc 05 §3)
apps/web          Next.js 15 — PWA + public site (doc 05 §4)
packages/shared   Zod + pure rules (source of truth for JSONB shapes)
packages/ui       Design system (doc 07)
packages/config   Shared ESLint/tsconfig
```

The full architecture, including a diagram, the sync protocol and the decision records, is in [docs/05-arquitetura.md](docs/05-arquitetura.md).

## Running locally

Copy `apps/api/.env.example` to `apps/api/.env` before starting the API.

```bash
pnpm install                 # install the workspace
pnpm infra:up                # start Postgres + Redis + Mailpit (docker-compose.dev.yml)
pnpm db:migrate              # apply migrations (apps/api)
pnpm db:seed                 # seed the public library
pnpm dev                     # start api (:3333) and web (:3000) via turbo
pnpm build | lint | typecheck | test   # all via turbo
```

### Exporting the public demo

The connection toggle in the demo is simulated. In the static portfolio export, `NEXT_PUBLIC_OPS_DEMO=true` enables a service worker scoped to `/portfolio/opschecklist/`, and the export script precaches the demo's shell and assets. Resetting the demo only affects your own demo database.

To export only the public pages and their assets:

```bash
node scripts/export-demo.mjs /path/to/opschecklist
```

The script works on a temporary copy, keeps the production API and database out of the export, and does not change the authenticated app. Operation and rules for the live demo: [docs/14-public-live-demo.md](docs/14-public-live-demo.md).

## Tests

```bash
pnpm test               # all workspace tests via turbo
pnpm test:public-api    # public demo API tests
```

CI requires `lint`, `typecheck`, `test` and `build` to pass before merge (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## Docs

Product, business-rule and architecture docs live in [`docs/`](docs/) and are written in Portuguese.

| # | Document | Contents |
|---|----------|----------|
| 00 | [Analysis and decision](docs/00-analise-e-decisao.md) | Evaluation of the 10 candidates, scoring matrix, rationale for the choice |
| 01 | [Product vision](docs/01-visao-do-produto.md) | Problem, personas, competition, positioning, pricing, metrics |
| 02 | [Business rules](docs/02-regras-de-negocio.md) | Numbered rules (RN-xxx) by domain, the functional source of truth |
| 03 | [Requirements](docs/03-requisitos.md) | Epics, user stories with acceptance criteria, non-functional requirements |
| 04 | [Data model](docs/04-modelo-de-dados.md) | ERD, tables, indexes, multi-tenancy, auditing |
| 05 | [Architecture](docs/05-arquitetura.md) | Stack, monorepo, offline sync, infrastructure, security/LGPD |
| 06 | [API](docs/06-api.md) | REST conventions, endpoints by resource, sync protocol |
| 07 | [Design & frontend](docs/07-design-frontend.md) | Visual direction, tokens, key screens, offline UX, accessibility |
| 08 | [Delivery plan](docs/08-plano-de-entrega.md) | Phases, sprints, DoR/DoD, risk register, launch criteria |
| 09 | [Go-to-market](docs/09-go-to-market.md) | Funnel, free tool, programmatic SEO, launch, targets |
| 10 | [Platform strategy](docs/10-estrategia-plataforma.md) | Web vs. mobile vs. hybrid; Web + Android (PWA), iOS out of the MVP, trigger for going native |
| 14 | [Public live demo](docs/14-public-live-demo.md) | Operation and rules for the public demo |

Suggested reading order:

1. **To understand the why:** 00 → 01 → 10
2. **To build:** 02 → 03 → 04 → 05 → 06 → 07
3. **To plan and execute:** 08 → 09
