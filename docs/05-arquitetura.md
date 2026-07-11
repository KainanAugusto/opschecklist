# 05 — Arquitetura

Princípio diretor: **arquitetura barata de operar e simples de raciocinar**, com a complexidade concentrada no único lugar onde ela paga o aluguel — a sincronização offline. Todo o resto é deliberadamente convencional.

## 1. Visão geral

```mermaid
flowchart LR
    subgraph Cliente
        PWA["PWA Next.js\n(Service Worker + IndexedDB)"]
        PUB["Site público + gerador\n(SSG/ISR)"]
    end
    subgraph Servidor
        API["API NestJS\n(REST)"]
        WORK["Workers BullMQ\n(mesmo processo ou separado)"]
        PG[(PostgreSQL 16)]
        RD[(Redis)]
        S3[(S3 - fotos/PDFs)]
    end
    STRIPE[Stripe]
    PUSH[Web Push / SMTP]

    PWA -->|REST + sync| API
    PUB --> API
    API --> PG
    API --> RD
    API -->|presigned PUT| S3
    PWA -->|upload direto| S3
    WORK --> PG
    WORK --> PUSH
    STRIPE -->|webhooks| API
```

## 2. Monorepo

```
opschecklist/
├── apps/
│   ├── web/          # Next.js 15 App Router — app autenticado (PWA) + site público/SEO
│   └── api/          # NestJS — REST, workers BullMQ, webhooks
├── packages/
│   ├── shared/       # Tipos, schemas Zod (fonte da verdade das formas JSONB), constantes de RN
│   ├── ui/           # Design system (doc 07): tokens, componentes
│   └── config/       # eslint, tsconfig, tailwind preset
├── turbo.json / pnpm-workspace.yaml
```

- **Por que Next público + app no mesmo app/web:** o funil (RN-K) e o app compartilham componentes de checklist (o gerador público É o editor de template com menos features). Rotas públicas em SSG/ISR; app em rotas autenticadas client-heavy.
- **Por que NestJS separado (e não API routes do Next):** workers BullMQ, webhooks Stripe e jobs de agendamento pedem processo de vida longa; e o protocolo de sync merece camada própria testável fora do framework de UI.

## 3. Backend (NestJS)

Módulos espelham os domínios do doc 02: `auth`, `orgs`, `units`, `users`, `templates`, `schedules`, `executions`, `sync`, `issues`, `notifications`, `billing`, `reports`, `public-library`, `audit`.

- **Auth:** JWT access 15 min + refresh com rotação (httpOnly cookie). Sessões de quiosque: token de dispositivo (RN-A07) + PIN abre sessão curta de operador. argon2id. Rate limit por IP e por conta (login, gerador público).
- **Autorização:** guard central resolve `(user, org, unidades, papel)` uma vez por request; decorators por papel; escopo de tenant injetado no Prisma (doc 04 §4).
- **Jobs (BullMQ):** `materializer` (RN-D04, roda de hora em hora, idempotente por `(schedule_id, scheduled_date, occurrence)`); `state-transitions` (RN-D05, a cada minuto, varre por índice parcial); `notifications` (RN-H02/H03); `daily-digest` (por unidade, 07:00 local); `pdf-reports` (S06.3, assíncrono); `issue-escalation` (RN-G04/G07); `billing-lifecycle` (RN-I03/I05); `data-export` (RN-J02); `photo-gc` (órfãs de upload abandonado).
- **PDF:** Puppeteer renderizando template HTML (reaproveita componentes de visualização) com hash SHA-256 no rodapé (NFR-07).
- **E-mail:** SES (ou SMTP genérico via envs) com templates MJML compilados.

## 4. Frontend (Next.js PWA)

- **Estado servidor:** TanStack Query. **Estado offline:** Dexie (IndexedDB) como cache persistente + fila de mutações (§6). A tela de execução lê/escreve **sempre no Dexie** (fonte local primeiro); a rede é um detalhe de fundo.
- **Service Worker (Workbox via Serwist):** precache do shell do app; runtime cache de dados da fila do turno; **Background Sync API do Chrome/Android como caminho principal** (sync em segundo plano com o app fechado), com flush em foreground/reconexão como rede de segurança. iOS está fora de escopo no MVP (doc 10).
- **Fotos:** comprimidas no cliente (canvas, máx 1920px), gravadas como Blob no IndexedDB, upload por presigned URL com retry exponencial; a execução conclui sem esperar uploads (RN-E09) — `photos.uploaded_at` marca a pendência.
- **i18n:** next-intl, PT-BR/EN, strings 100% externalizadas (NFR-08).
- **Analytics:** Plausible/Umami self-hosted (NFR-06) + eventos de produto próprios (ativação, funil) em tabela do Postgres.

## 5. Decisões registradas (ADR resumido)

| # | Decisão | Alternativa rejeitada | Motivo |
|---|---|---|---|
| ADR-1 | PWA offline-first, **alvo Web + Android (iOS fora do MVP)** | Apps nativos / Capacitor no MVP; suporte a iOS no MVP | 1 código, sem review de loja, instalação por link/QR na loja. Cortar iOS entrega o stack PWA completo do Chrome/Android (Background Sync, Web Push, sem eviction). TWA/wrapper e iOS ficam como opção futura sob gatilho. **Análise completa: doc 10.** |
| ADR-2 | Fila de mutações própria (§6) | CRDT/ElectricSQL/PowerSync | O domínio é append-mostly com conflitos raros e semânticos (RN-E08); CRDT genérico é complexidade sem retorno. SaaS de sync viola custo-zero. |
| ADR-3 | REST + OpenAPI | GraphQL/tRPC | Protocolo de sync exige endpoints idempotentes explícitos; REST + tipos compartilhados via `packages/shared` cobre; tRPC acoplaria o sync ao TypeScript do cliente. |
| ADR-4 | Materializar execuções (RN-D04) | Calcular ocorrências on-the-fly | Instância materializada dá alvo estável para sync offline, atribuição, notificação e auditoria. Custo de storage é trivial. |
| ADR-5 | Postgres para tudo (incl. eventos de produto e notificações) | Adicionar Mongo/Timeseries/etc | Menos peças = NFR-10. Redis só como transporte do BullMQ e cache quente. |

## 6. Protocolo de sincronização offline (a peça crítica)

### Modelo
- Toda escrita do cliente é uma **mutação** `{client_uuid, kind, payload, device_time}` gravada na fila local (Dexie) e aplicada otimisticamente na UI.
- Flush da fila: em lote, em ordem, via `POST /sync/mutations`. O servidor grava em `sync_mutations` (doc 04) — **replay do mesmo `client_uuid` devolve o resultado original sem reaplicar** (idempotência total; resolve retry de rede).
- Respostas trazem o estado canônico; o cliente reconcilia o Dexie e invalida queries.
- IDs de entidades criadas offline: UUID v7 gerado no cliente — sem remapeamento de ID.

### Regras de resolução (os 5 cenários testáveis — S04.3)

| # | Cenário | Resolução |
|---|---|---|
| 1 | Dois operadores assumiram a mesma execução offline | Vence quem **concluiu** primeiro (hora de chegada no servidor); a outra conclusão vira `execucao_duplicada` anexada, Gestor notificado (RN-E08). Se nenhum concluiu ainda: vence o primeiro claim a sincronizar; o segundo recebe a execução de volta como disponível-para-outro e a UI explica. |
| 2 | Mesmo usuário respondeu o mesmo item em dois dispositivos | Last-write-wins por `device_time` dentro do mesmo usuário; ambas ficam na trilha (answers têm histórico via audit). |
| 3 | Retry/replay de mutação (rede caiu no meio do flush) | `sync_mutations` devolve resultado original — nunca duplica (chave `client_uuid`). |
| 4 | Execução expirou (`perdida`) enquanto o operador estava offline com ela em andamento | Se as respostas têm `device_time` dentro da janela → aceita como `concluida` com flag `late_sync` (RN-E06); se fora da janela → servidor rejeita conclusão, preserva respostas como anotação, UI explica o motivo. |
| 5 | Upload de foto falhou mas a execução concluiu | Conclusão vale; foto fica pendente com retry; após 72h sem upload, Gestor é notificado de evidência ausente e o item aparece com marcador "evidência não sincronizada". |

### O que NUNCA é offline
Administração (templates, agendamentos, usuários, billing, dashboards) — escopo deliberado que corta ~80% da superfície de conflito (RN-E07).

### Plataforma-alvo
Web (desktop/responsivo) + **Android via PWA**. iOS fora de escopo no MVP — decisão e gatilho de revisão no doc 10.

## 7. Segurança e privacidade

- OWASP ASVS L1 como checklist de release (NFR-05); dependabot/renovate; secrets via env/SSM, nunca no repo.
- Isolamento de tenant: 3 camadas (doc 04 §4) + testes cross-tenant obrigatórios no CI.
- S3: bucket privado; leitura por URL presigned curta; upload presigned com validação de content-type/размер; fotos nunca públicas.
- LGPD/GDPR: RN-J completo; DPA modelo publicado; registro de tratamento simples mantido no repositório.
- Backups: PITR do Postgres gerenciado (NFR-11); restore testado 1×/trimestre (agendado no plano, doc 08).

## 8. Infraestrutura e custo

**Fase MVP → ~200 organizações (alvo NFR-10: ≤ US$80/mês):**

| Peça | Escolha | Custo/mês |
|---|---|---|
| API + workers + web | 1 VPS (Hetzner CX32 ou Lightsail 4GB) com Docker Compose + Caddy | ~US$15–25 |
| PostgreSQL | Neon (Launch) ou RDS t4g.micro | US$0–19 |
| Redis | No próprio VPS (container) | US$0 |
| S3 + CDN | S3 + CloudFront (fotos comprimidas ~300KB) | ~US$5–15 |
| E-mail | SES | ~US$1 |
| Push | Web Push (VAPID) | US$0 |
| Monitoramento | Uptime Kuma + Sentry free tier + Plausible self-hosted | US$0 |
| **Total** | | **~US$25–60** |

Caminho de crescimento sem rearquitetura: separar worker do API (mesmo compose → 2 serviços), Postgres gerenciado maior, réplica de leitura para dashboards. Nada disso muda o código.

## 9. Ambientes, CI/CD e qualidade

- `local` (compose) → `staging` (mesmo VPS, subdomínio) → `prod`. Migrations rodam no deploy com gate manual em prod.
- GitHub Actions: lint + typecheck + testes + build por PR; deploy por tag.
- **Pirâmide de testes:** unidade (regras de negócio puras — cálculo de conformidade, janelas/fuso, transições de estado); integração (API + Postgres via testcontainers — autorização cross-tenant, protocolo de sync §6, webhooks Stripe); e2e fino (Playwright: onboarding→agendar→executar→NC→dashboard, incluindo cenário offline com rede desligada via CDP).
- Convenções de código, commits (conventional commits) e branch (trunk-based com PRs curtos) definidas no CONTRIBUTING quando o repo nascer.
