# 04 — Modelo de Dados

PostgreSQL 16 + Prisma. IDs: UUID v7 (ordenáveis por tempo, gerados no cliente quando offline — RN-E07). Todas as tabelas de domínio carregam `organization_id` para isolamento de tenant (§4).

## 1. Diagrama entidade-relacionamento

```mermaid
erDiagram
    ORGANIZATION ||--o{ UNIT : possui
    ORGANIZATION ||--o{ USER : possui
    ORGANIZATION ||--|| SUBSCRIPTION : tem
    UNIT ||--o{ SECTOR : contem
    USER }o--o{ UNIT : "atua em (user_unit)"
    UNIT ||--o{ KIOSK_DEVICE : autoriza
    ORGANIZATION ||--o{ TEMPLATE : possui
    TEMPLATE ||--o{ TEMPLATE_VERSION : versiona
    TEMPLATE_VERSION ||--o{ TEMPLATE_ITEM : contem
    TEMPLATE }o--o{ UNIT : "publicado em (template_publication)"
    TEMPLATE ||--o{ SCHEDULE : agenda
    SCHEDULE ||--o{ EXECUTION : materializa
    TEMPLATE_VERSION ||--o{ EXECUTION : "congela versao"
    EXECUTION ||--o{ ANSWER : registra
    TEMPLATE_ITEM ||--o{ ANSWER : responde
    ANSWER ||--o{ PHOTO : evidencia
    ANSWER ||--o{ ISSUE : origina
    EXECUTION ||--o{ ISSUE : origina
    ISSUE ||--o{ ISSUE_EVENT : historico
    USER ||--o{ NOTIFICATION : recebe
    ORGANIZATION ||--o{ AUDIT_LOG : registra
```

## 2. Tabelas (campos essenciais)

### Identidade e tenancy

| Tabela | Campos-chave | Observações |
|---|---|---|
| `organizations` | id, name, slug, plan (`free/starter/pro`), trial_ends_at, settings JSONB, locale, region, created_at | `settings`: exigência de foto em NC (RN-G05) etc. |
| `units` | id, org_id, name, **timezone**, active, created_at | Fuso é a base de todo cálculo temporal (RN-B03). |
| `sectors` | id, unit_id, name, position | "Geral" implícito não é linha — é `sector_id NULL`. |
| `users` | id, org_id, name, email?, password_hash?, role (`admin/manager/operator`), pin_hash?, status (`active/inactive/invited`), locale, pseudonymized_at? | E-mail nullable p/ operador-PIN (RN-A06). Unique `(org_id, email)`. |
| `user_units` | user_id, unit_id | Escopo de visibilidade (RN-A04). |
| `invites` | id, org_id, email, role, unit_ids[], token_hash, expires_at, accepted_at? | RN-A05. |
| `kiosk_devices` | id, unit_id, name, token_hash, created_by, expires_at, revoked_at? | RN-A07. |
| `subscriptions` | org_id (PK), stripe_customer_id, stripe_subscription_id, status, current_period_end, unit_quantity | Espelho local dos webhooks Stripe (RN-I0x). |

### Templates

| Tabela | Campos-chave | Observações |
|---|---|---|
| `templates` | id, org_id, current_version_id, archived_at?, created_by | Arquivar ≠ excluir (RN-C06). |
| `template_versions` | id, template_id, version (int), name, description, created_by, created_at | Imutável após criação (RN-C05). |
| `template_items` | id, template_version_id, position, type (`yes_no/choice/number/text/photo`), label, critical bool, config JSONB | `config`: opções e quais reprovam, min/max/unidade, fail_on, allow_na, require_photo, require_note, camera_only (RN-C02–C07). |
| `template_publications` | template_id, unit_id, sector_id? | Onde o template está ativo (RN-C01). |

### Agendamento e execução

| Tabela | Campos-chave | Observações |
|---|---|---|
| `schedules` | id, org_id, template_id, unit_id, sector_id?, recurrence JSONB, window_start_time, window_end_time, tolerance_minutes, assignee_config JSONB, pause_dates DATE[], active | `recurrence`: `{type: daily/weekly/monthly, occurrences: [{label, window}], weekdays, day_of_month}` (RN-D01–D03). |
| `executions` | id, org_id, unit_id, schedule_id?, template_version_id, status, scheduled_date, window_opens_at, window_closes_at, expires_at, assigned_user_id?, started_at?, completed_at?, completed_by?, signature_s3_key?, late_sync bool, is_adhoc bool, duplicate_of_id?, client_uuid | Estados RN-D05. `client_uuid` = chave de idempotência do sync. Timestamps UTC; exibição no fuso da unidade. |
| `answers` | id, execution_id, template_item_id, value JSONB, result (`pass/fail/na`), note?, answered_by, device_time, server_time, origin (`online/offline`) | RN-E06. Unique `(execution_id, template_item_id)`. |
| `photos` | id, answer_id, s3_key, content_hash, width, height, bytes, uploaded_at? | `uploaded_at NULL` = pendente de upload (RN-E09). |
| `sync_mutations` | client_uuid (PK), user_id, kind, applied_at, result JSONB | Ledger de idempotência: replay da mesma mutação retorna o resultado original sem reaplicar (doc 05 §6). |

### Não-conformidades, notificações, auditoria

| Tabela | Campos-chave | Observações |
|---|---|---|
| `issues` | id, org_id, unit_id, execution_id?, answer_id?, severity (`critical/normal`), status (`open/in_progress/resolved/verified/cancelled`), title, description, assigned_to?, due_at?, resolved_by/at?, verified_by/at?, cancel_reason? | RN-G01–G07. Check: `verified_by <> resolved_by` (app-level, exceção RN-G06). |
| `issue_events` | id, issue_id, type, actor_id, note?, photo_s3_keys[] , created_at | Trilha da NC. |
| `notifications` | id, user_id, type, payload JSONB, read_at?, created_at | Central in-app (RN-H01). |
| `notification_prefs` | user_id, event_type, push bool, email bool | RN-H01. |
| `audit_logs` | id, org_id, actor_id?, action, entity_type, entity_id, diff JSONB, ip, created_at | Append-only; sem UPDATE/DELETE via app (RN-J01). |

### Conteúdo público (funil)

| Tabela | Campos-chave | Observações |
|---|---|---|
| `public_templates` | id, segment, slug, locale, title, description, items JSONB, published | Biblioteca SEO (RN-K03); serve o gerador público e o S02.3. Sem org_id — conteúdo do produto. |

## 3. Índices críticos

```sql
-- Fila do operador (consulta mais quente do sistema)
CREATE INDEX idx_exec_unit_status ON executions (unit_id, status, window_closes_at);
-- Transições de estado por job (varredura global por tempo)
CREATE INDEX idx_exec_transitions ON executions (status, window_opens_at) WHERE status IN ('scheduled','available','in_progress');
-- Dashboard por período
CREATE INDEX idx_exec_org_date ON executions (organization_id, scheduled_date DESC);
-- NCs abertas/vencidas
CREATE INDEX idx_issues_open ON issues (organization_id, status, due_at) WHERE status IN ('open','in_progress');
-- Isolamento + listagens padrão: toda tabela de domínio tem índice iniciando por organization_id
```

## 4. Estratégia multi-tenant

- **Modelo:** pool único (shared schema) com `organization_id` em toda tabela de domínio — o padrão certo para milhares de tenants pequenos.
- **Enforcement em camadas:** (1) escopo obrigatório injetado por extensão do Prisma Client a partir do contexto de autenticação — query sem tenant explode em erro de desenvolvimento; (2) suíte de testes de autorização cross-tenant (NFR-05); (3) RLS do Postgres como defesa em profundidade planejada para quando houver acesso SQL fora do app (relatórios, BI).
- **Cargas por tenant esperadas:** 10 execuções/dia × 20 itens × 365 dias ≈ 73k answers/ano por unidade — Postgres puro aguenta milhares de unidades sem particionamento. Reavaliar particionamento por range de data em `answers`/`executions` a partir de ~50M linhas.

## 5. Convenções

- Soft delete apenas onde regra exige preservação (`archived_at`, `deactivated_at`); nada de `deleted_at` genérico.
- Timestamps sempre `timestamptz` UTC; conversão de fuso na borda (API/UI) usando o fuso da unidade.
- JSONB para estruturas polimórficas (config de item, recorrência, valor de resposta) com validação Zod compartilhada entre front e back (pacote `shared` do monorepo, doc 05 §2) — o banco não valida essas formas, o schema Zod é a fonte da verdade.
- Migrations via Prisma Migrate; nunca editar migration aplicada; seeds separados para biblioteca pública e dados de demo.
