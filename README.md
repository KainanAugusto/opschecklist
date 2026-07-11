# OpsChecklist

**Checklists operacionais digitais para negócios com procedimentos repetitivos** — restaurantes, hotéis, clínicas, oficinas e fábricas. Substitui o checklist de papel por execução rastreável: quem fez, quando, com foto, e o que falhou.

> Status: **Fase de documentação** — nenhuma linha de código escrita ainda.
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
