# 08 — Plano de Entrega

**Contexto de capacidade:** fundador solo, desenvolvimento em tempo parcial (~15–20h/semana). Sprints de 2 semanas. Capacidade planejada inicial: **10 pts/sprint** — chute educado a calibrar; a partir do Sprint 3, o commitment passa a usar a média real com margem (regra do intervalo de confiança de 70%: nunca comprometer acima do que se entregou em 70% dos sprints). Backlog total do MVP: **102 pts** (doc 03) ⇒ ~10–11 sprints ≈ **5,5 meses** + Sprint 0.

## 1. Fases e roadmap

```
Fase 0 ─ Sprint 0        Fundação técnica + spike de risco
Fase 1 ─ Sprints 1–4     Núcleo vendável (online-first)
Fase 2 ─ Sprints 5–7     Offline + NCs + notificações
Fase 3 ─ Sprints 8–9     Dashboard/relatórios + billing
Fase 4 ─ Sprints 10–11   Funil público + beta fechado + lançamento
```

### Sprint 0 (não pontuado) — Fundação
Monorepo (Turborepo/pnpm), CI, compose local, esqueleto Nest+Next, Prisma com migrations iniciais (doc 04), tokens do design system (doc 07 §2), **spike do sync offline (alvo Android/Chrome — doc 10)**: prova de conceito Dexie + fila de mutações + replay idempotente nos cenários 1 e 3 do doc 05 §6, mais os critérios enxutos do doc 10 §3 (quota de storage para fila + fotos no device Android fraco; Background Sync + câmera). *Gate de saída:* spike validado no Chrome/Android. Se falhar, a decisão ADR-1 é revisada AQUI, não no Sprint 6.

### Fase 1 — Núcleo vendável (S1–S4, ~40 pts)
| Sprint | Objetivo do sprint | Stories |
|---|---|---|
| S1 | "Uma conta existe e tem equipe" | S01.1, S01.3, S02.4 (8) |
| S2 | "Um procedimento vira template" | S02.1, S02.2 (8) |
| S3 | "O sistema cobra execução na hora certa" | S03.1, S03.2, S04.1 (11) |
| S4 | "Um checklist é executado (online) e vira registro" | S04.4, S04.5, S06.2, S02.3 (11) |
*Marco M1 (fim S4):* demo interna do fluxo completo online. Primeiros 5 usuários de design partner (conhecidos com restaurante/clínica) começam a usar em staging.

### Fase 2 — A promessa do produto (S5–S7, ~29 pts)
| Sprint | Objetivo | Stories |
|---|---|---|
| S5 | "Funciona sem internet" | S04.2 (8) |
| S6 | "Conflitos não perdem dados" + quiosque | S04.3, S01.4 (7) |
| S7 | "Falha vira ação rastreável" + avisos | S05.1–S05.3, S07.1, S07.2 (13) |
*Marco M2 (fim S7):* teste de campo real — 1 dia de operação de um design partner 100% no app, incluindo queda de rede forçada. Critério: zero perda de dado.

### Fase 3 — Pronto para cobrar (S8–S9, ~21 pts)
| Sprint | Objetivo | Stories |
|---|---|---|
| S8 | "O dono vê a operação de longe" | S06.1, S06.3, S06.4, S01.2 (13) |
| S9 | "Dá para pagar sozinho" | S08.1, S08.2 (8) |
*Marco M3 (fim S9):* primeira cobrança de teste real processada; onboarding self-service completo medido (wizard S01.2 fecha a fase de produto).

### Fase 4 — Lançamento (S10–S11, ~13 pts + hardening)
| Sprint | Objetivo | Stories |
|---|---|---|
| S10 | "O funil existe" | S09.1, S09.2, S10.1, S10.2 (13) |
| S11 | Hardening: suite cross-tenant completa, ASVS L1, teste de restore de backup, Lighthouse/perf budget, 25 templates da biblioteca revisados, beta aberto | — |
*Marco M4:* **lançamento público** (plano no doc 09 §6). Critérios de go/no-go abaixo.

## 2. Critérios de lançamento (go/no-go do M4)

1. Teste de campo M2 repetido com 3 design partners sem perda de dados.
2. Suíte de autorização cross-tenant 100% verde no CI (NFR-05).
3. Fluxo dinheiro-completo testado: trial → assinatura → falha de cartão → dunning → leitura (RN-I03/I05).
4. Restore de backup executado com sucesso em staging (NFR-11).
5. p95 e Lighthouse dentro dos NFR-02/03.
6. Páginas legais publicadas: ToS, Privacidade, DPA (RN-J03).
7. 25 templates públicos publicados com páginas SEO indexáveis.

## 3. Processo (Scrum adaptado a solo)

- **Planning (30 min, 1ª segunda):** seleciona pelo objetivo do sprint, não por encher capacidade. Objetivo em uma frase — se uma story não serve ao objetivo, não entra.
- **Registro diário (2 min):** nota curta de progresso/bloqueio (vira histórico para retro e para calibrar velocity).
- **Review (fim do sprint):** demo gravada em vídeo de 3 min (força honestidade sobre "pronto de verdade"; vira material de changelog/marketing depois).
- **Retro (15 min):** 1 melhoria acionável por sprint, no máximo. Menos é mais em time de um.
- **Métricas de processo:** velocity por sprint, CV (alvo <20% após S4), % de objetivo de sprint atingido (alvo >85%), aging de bloqueios (>3 dias = decidir cortar escopo ou pedir ajuda externa).

### Definition of Ready
Story tem: RNs referenciadas, critérios de aceite verificáveis, estimativa, e desenho de tela (quando UI) apontando para o doc 07.

### Definition of Done
Código + testes das RNs citadas + i18n PT/EN + estados offline/erro/vazio (doc 07 §5) quando UI + migration reversível + demo no vídeo de review + zero regressão na suite.

## 4. Registro de riscos (P×I 1–5; exposição = P×I; resposta por limiar: ≥15 mitigar ativamente, 8–14 monitorar com gatilho, <8 aceitar)

| ID | Risco | P | I | Exp. | Resposta |
|---|---|---|---|---|---|
| R1 | Sync offline / quota de storage em device Android fraco (Android Go) | 2 | 3 | 6 | **Monitorar/aceitar:** iOS fora de escopo removeu o grosso do risco (doc 10); Background Sync é nativo no Chrome/Android; spike do Sprint 0 valida quota no device fraco; escopo offline mínimo por RN-E07. |
| R2 | Ativação self-service abaixo de 40% (produto exige mudança de hábito da equipe do cliente) | 3 | 5 | **15** | **Mitigar:** wizard S01.2 tratado como feature de 1ª classe; 5 design partners desde M1 observados de perto; biblioteca de templates elimina página em branco. |
| R3 | Fundador solo: sprint perdido por vida/trabalho | 4 | 3 | 12 | Monitorar: buffer já embutido (velocity conservadora); gatilho = 2 sprints <60% do objetivo → replanejar calendário, não escopo de qualidade. |
| R4 | SEO demora a rankear → funil vazio no lançamento | 4 | 3 | 12 | Monitorar: publicar páginas de template já no S10 (antes do lançamento); canais pagos $0 alternativos no doc 09 §6; gatilho = <500 visitas/mês no mês 3 pós-launch → dobrar templates e long-tail. |
| R5 | Scope creep de design partners (pedidos enterprise) | 3 | 3 | 9 | Monitorar: não-escopo do doc 01 §6 é contrato; pedidos viram backlog pós-MVP com regra "3 clientes pagantes pedindo". |
| R6 | Concorrente incumbente lança oferta PME barata | 2 | 4 | 8 | Aceitar/monitorar: condição de revisita já definida (doc 00 §5). |
| R7 | Custo de infra estoura NFR-10 | 1 | 2 | 2 | Aceitar: arquitetura já dimensionada (doc 05 §8). |

## 5. Pós-MVP (backlog de fase 2 do produto — não prometido)
Relatórios agendados por e-mail, API pública (plano Pro), wrapper de app store (se demanda), templates com fotos de referência por item, modo auditoria externa (link somente-leitura para fiscal/franqueadora), sa-east-1, e o que os 3+ clientes pagantes pedirem.
