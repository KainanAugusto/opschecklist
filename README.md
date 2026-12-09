# OpsChecklist

> **In English** — OpsChecklist turns paper operational checklists (restaurants, hotels, clinics, workshops) into traceable execution: who did what, when, with photo evidence, and what failed. It is an offline-first PWA: answers are queued in IndexedDB and synced idempotently, so retries never create duplicates.
>
> **Stack:** Next.js (PWA) · NestJS · PostgreSQL + Prisma · Redis + BullMQ · S3 · Stripe · Web Push · Turborepo/pnpm. Product, business-rule and architecture docs (in Portuguese) live in [`docs/`](docs/). Live demo: https://kainan.site/portfolio/opschecklist/


**Checklists operacionais digitais para negócios com procedimentos repetitivos** — restaurantes, hotéis, clínicas, oficinas e fábricas. Substitui o checklist de papel por execução rastreável: quem fez, quando, com foto, e o que falhou.

> Status: **Implementação em andamento** — API, interface do operador, sincronização offline e testes implementados. A demonstração pública usa dados locais e não representa uma implantação SaaS em produção.
> Decisão de produto tomada em 2026-07-10 após análise comparativa de 10 candidatos (ver doc 00).

## A tese em uma frase

Todo turno de todo restaurante/hotel/fábrica do mundo executa checklists em papel que ninguém audita; um PWA offline-first a US$29–49/mês torna isso rastreável — e o negócio nunca cancela depois de implantar, porque o sistema vira o registro operacional da empresa.

## Documentação

| # | Documento | Conteúdo |
|---|-----------|----------|
| 00 | [Análise e decisão](docs/00-analise-e-decisao.md) | Avaliação dos 10 candidatos, matriz de pontuação, racional da escolha |
| 01 | [Visão do produto](docs/01-visao-do-produto.md) | Problema, personas, concorrência, posicionamento, pricing, métricas |
| 02 | [Regras de negócio](docs/02-regras-de-negocio.md) | Regras numeradas (RN-xxx) por domínio — fonte da verdade funcional |
| 03 | [Requisitos](docs/03-requisitos.md) | Épicos, user stories com critérios de aceite, requisitos não-funcionais |
| 04 | [Modelo de dados](docs/04-modelo-de-dados.md) | ERD, tabelas, índices, multi-tenancy, auditoria |
| 05 | [Arquitetura](docs/05-arquitetura.md) | Stack, monorepo, sincronização offline, infra, segurança/LGPD |
| 06 | [API](docs/06-api.md) | Convenções REST, endpoints por recurso, protocolo de sync |
| 07 | [Design & frontend](docs/07-design-frontend.md) | Direção visual, tokens, telas-chave, UX offline, acessibilidade |
| 08 | [Plano de entrega](docs/08-plano-de-entrega.md) | Fases, sprints, DoR/DoD, registro de riscos, critérios de lançamento |
| 09 | [Go-to-market](docs/09-go-to-market.md) | Funil, ferramenta gratuita, SEO programático, lançamento, metas |
| 10 | [Estratégia de plataforma](docs/10-estrategia-plataforma.md) | Web vs Mobile vs Híbrido; decisão Web + Android (PWA), iOS fora do MVP, gatilho para nativo |

## Ordem de leitura sugerida

1. **Para entender o porquê:** 00 → 01 → 10
2. **Para desenvolver:** 02 → 03 → 04 → 05 → 06 → 07
3. **Para planejar/executar:** 08 → 09

## Stack (resumo)

Next.js 15 (App Router, **PWA — alvo Web + Android; iOS fora de escopo no MVP**) · NestJS · PostgreSQL + Prisma · Redis + BullMQ · S3 (fotos) · Stripe · Web Push (VAPID) · Turborepo/pnpm. **Zero APIs pagas de terceiros** além de infra e Stripe.

## Demonstração pública

A rota `/demo` permite responder um checklist, concluir com assinatura, recarregar a página, sincronizar e reenviar a confirmação sem duplicar seus IDs. Usa a mesma `SyncQueue` do operador e IndexedDB em um banco separado (`opsck-public-live-v2`). Uma API pública isolada confirma e persiste as respostas em SQLite, com sessões individuais e reenvio idempotente. A assinatura permanece no aparelho.

O controle de conexão é demonstrativo. Na exportação estática do portfólio, `NEXT_PUBLIC_OPS_DEMO=true` habilita um service worker restrito a `/portfolio/opschecklist/`; o script de exportação precacheia o shell e os assets dessa demonstração. O reset afeta apenas seu banco demonstrativo.

Exportar apenas as páginas públicas e seus assets: `node scripts/export-demo.mjs /caminho/para/opschecklist`. O script usa uma cópia temporária, mantém a API e o banco de produção fora do export e não altera o app autenticado.


### Demonstração pública online

A demonstração usa persistência e confirmação reais com isolamento por sessão e
reenvio idempotente. Veja [operação e regras](docs/14-public-live-demo.md).
