# 06 — Especificação da API

REST, JSON, versionada por prefixo (`/v1`). OpenAPI gerado do código (Nest + decorators) é o contrato executável; este doc fixa convenções e o mapa de endpoints. Tipos e schemas Zod vivem em `packages/shared`.

## 1. Convenções

- **Auth:** `Authorization: Bearer <access>` (15 min) + refresh via cookie httpOnly `POST /v1/auth/refresh`. Quiosque: header `X-Kiosk-Token` + sessão de operador por PIN.
- **Tenancy:** o tenant vem do token; **nunca** de parâmetro. Rotas não expõem `organizationId`.
- **Erros:** problem+json — `{type, title, status, detail, errors?[]}`. Códigos de negócio estáveis em `type` (ex.: `plan_limit_exceeded`, `execution_window_closed`, `stale_mutation`).
- **Paginação:** cursor (`?cursor=&limit=`), resposta `{data, nextCursor}`. Ordenação estável por UUID v7.
- **Idempotência:** todas as mutações de execução aceitam/exigem `client_uuid` (doc 05 §6). Webhooks Stripe idempotentes por `event.id`.
- **Datas:** ISO 8601 UTC; campos `*_local` derivados no fuso da unidade quando a UI precisa.

## 2. Endpoints por módulo

### Auth & conta
| Método | Rota | Descrição |
|---|---|---|
| POST | `/v1/auth/register` | Conta + organização + 1ª unidade (S01.1) |
| POST | `/v1/auth/login` · `/v1/auth/refresh` · `/v1/auth/logout` | Sessão |
| POST | `/v1/auth/verify-email` · `/v1/auth/forgot-password` · `/v1/auth/reset-password` | Ciclo de credenciais |
| POST | `/v1/kiosk/pair` | Gestor autentica dispositivo (retorna kiosk token) — RN-A07 |
| POST | `/v1/kiosk/session` | PIN → sessão curta de operador |
| DELETE | `/v1/kiosk/devices/:id` | Revogação remota |

### Organização, unidades, equipe
| Método | Rota | Descrição |
|---|---|---|
| GET/PATCH | `/v1/org` | Dados e settings da organização |
| GET/POST | `/v1/units` · PATCH/DELETE `/v1/units/:id` | Unidades (delete = desativar, RN-B04) |
| GET/POST/PATCH/DELETE | `/v1/units/:id/sectors[...]` | Setores |
| GET | `/v1/users` · PATCH `/v1/users/:id` | Equipe, papéis, vínculos (RN-A02/A04) |
| POST | `/v1/invites` · POST `/v1/invites/:id/resend` · POST `/v1/invites/accept` | Convites (RN-A05) |
| POST | `/v1/users/pin-operator` | Operador por PIN (RN-A06) |
| POST | `/v1/users/:id/pseudonymize` | RN-J04 |

### Templates e biblioteca
| Método | Rota | Descrição |
|---|---|---|
| GET/POST | `/v1/templates` | Lista/cria (cria já com versão 1) |
| GET | `/v1/templates/:id` | Detalhe com versão corrente |
| POST | `/v1/templates/:id/versions` | Nova versão (RN-C05) — payload completo de itens |
| POST | `/v1/templates/:id/publish` | Publicações em unidades/setores |
| POST | `/v1/templates/:id/archive` · `/duplicate` | RN-C06, S02.4 |
| GET | `/v1/library/templates?segment=` | Biblioteca pública autenticada (S02.3) |
| POST | `/v1/library/templates/:id/import` | Copia para a organização |

### Agendamentos
| Método | Rota | Descrição |
|---|---|---|
| GET/POST | `/v1/schedules` · PATCH/DELETE `/v1/schedules/:id` | RN-D01–D03 |
| GET | `/v1/schedules/:id/preview?days=7` | Próximas ocorrências (S03.1) |

### Execuções e sync
| Método | Rota | Descrição |
|---|---|---|
| GET | `/v1/executions?unit=&status=&from=&to=` | Fila e histórico (índice quente, doc 04 §3) |
| GET | `/v1/executions/:id` | Detalhe imutável (respostas, fotos, trilha) |
| POST | `/v1/executions/adhoc` | Execução avulsa (RN-D07) |
| POST | `/v1/sync/mutations` | **Lote de mutações offline** — claim/release, answer, complete, sign (doc 05 §6) |
| GET | `/v1/sync/state?since=` | Delta para reconciliação do cache local |
| POST | `/v1/executions/:id/annotations` | Retificação de Gestor (RN-E05) |
| POST | `/v1/uploads/presign` | URL presigned para foto/assinatura (valida tipo/tamanho) |
| POST | `/v1/uploads/confirm` | Marca `uploaded_at`, valida hash (RN-E09) |

### Não-conformidades
| Método | Rota | Descrição |
|---|---|---|
| GET/POST | `/v1/issues` | Lista (filtros status/severidade/vencidas) / abertura manual |
| PATCH | `/v1/issues/:id` | Atribuir, prazo (RN-G04) |
| POST | `/v1/issues/:id/transition` | `in_progress/resolved/verified/cancelled` com validações RN-G03–G06 |
| POST | `/v1/issues/:id/events` | Comentário/evidência |

### Dashboard, relatórios, notificações
| Método | Rota | Descrição |
|---|---|---|
| GET | `/v1/metrics/overview?units=&from=&to=` | Conformidade, pontualidade, NCs (RN-E10) |
| GET | `/v1/metrics/rankings` | Ranking de unidades (S06.1) |
| POST | `/v1/reports/execution/:id/pdf` · `/v1/reports/history/pdf` | Geração assíncrona → job + link (S06.3) |
| GET/PATCH | `/v1/notifications` · `/v1/notification-prefs` | Central e preferências (RN-H01) |
| POST | `/v1/push/subscribe` | Registro Web Push |

### Billing e conta
| Método | Rota | Descrição |
|---|---|---|
| POST | `/v1/billing/checkout` · `/v1/billing/portal` | Stripe Checkout/Portal (S08.1) |
| GET | `/v1/billing/status` | Plano, limites, uso corrente (RN-I06) |
| POST | `/v1/webhooks/stripe` | Ciclo de vida da assinatura (idempotente) |
| POST | `/v1/account/export` | ZIP completo assíncrono (RN-J02) |
| DELETE | `/v1/account` | Exclusão com confirmação dupla |

### Público (sem auth — rate limit agressivo)
| Método | Rota | Descrição |
|---|---|---|
| GET | `/v1/public/templates?segment=&locale=` · `/:slug` | Biblioteca SEO (RN-K03) |
| POST | `/v1/public/generate-pdf` | Gerador do funil (RN-K01, limite por dispositivo RN-K02) |

## 3. Contrato do lote de sync (o endpoint que importa)

```jsonc
POST /v1/sync/mutations
{
  "mutations": [
    { "client_uuid": "0197...", "kind": "execution.claim",    "payload": { "execution_id": "..." }, "device_time": "..." },
    { "client_uuid": "0198...", "kind": "execution.answer",   "payload": { "execution_id": "...", "item_id": "...", "value": {...}, "note": null }, "device_time": "..." },
    { "client_uuid": "0199...", "kind": "execution.complete", "payload": { "execution_id": "...", "signature_key": "..." }, "device_time": "..." }
  ]
}
// Resposta: por mutação — { client_uuid, status: "applied"|"replayed"|"rejected", code?, entity? }
// Regras de aceitação/rejeição: doc 05 §6 (cenários 1–5). Ordem do lote é respeitada; falha não interrompe o lote.
```
