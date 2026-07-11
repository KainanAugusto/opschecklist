# 03 — Requisitos: Épicos, User Stories e NFRs

Stories seguem o formato *Como [persona], quero [ação] para [valor]*, com critérios de aceite verificáveis. Estimativas em story points (Fibonacci) para alimentar o plano do doc 08. RNs referenciadas são do doc 02.

**Priorização (WSJF simplificado):** valor+urgência+redução de risco / tamanho. Ordem dos épicos abaixo já reflete o ranking.

---

## E01 — Fundação: conta, organização e onboarding (13 pts)

- **S01.1** (3) Como visitante, quero criar conta com e-mail+senha e criar minha organização em um único fluxo, para começar sem falar com ninguém. *Aceite:* fluxo único conta→organização→primeira unidade (nome+fuso, RN-B03); e-mail de verificação; senha argon2; sessão JWT+refresh.
- **S01.2** (5) Como Admin, quero um wizard de onboarding (unidade → setores → escolher modelo de checklist da biblioteca → agendar → convidar equipe), para estar operando em 10 minutos. *Aceite:* wizard pulável e retomável; checklist de progresso visível no dashboard até completar; ao final existe ≥1 agendamento ativo. Métrica de ativação instrumentada (doc 01 §8).
- **S01.3** (3) Como Admin, quero convidar Gestores/Operadores por e-mail e criar Operadores por PIN, para cobrir funcionários sem e-mail. *Aceite:* RN-A05, RN-A06; tela de equipe com papéis e unidades; reenvio de convite.
- **S01.4** (2) Como Gestor, quero ativar modo quiosque num tablet da loja, para operadores entrarem por PIN. *Aceite:* RN-A07 completo, incl. expiração de sessão e revogação remota.

## E02 — Templates de checklist (13 pts)

- **S02.1** (5) Como Gestor, quero montar um template com itens tipados e ordenáveis, para digitalizar meu procedimento. *Aceite:* todos os tipos de RN-C02 com validações; drag-and-drop; marcação de crítico (RN-C03) e N/A permitido (RN-C07); preview mobile ao lado.
- **S02.2** (3) Como Gestor, quero publicar o template em unidades e editar com versionamento, para evoluir o procedimento sem corromper histórico. *Aceite:* RN-C05, RN-C06; diff simples entre versões na trilha de auditoria.
- **S02.3** (3) Como Admin, quero partir de modelos prontos por segmento (restaurante, hotel, clínica, oficina, indústria), para não começar do zero. *Aceite:* ≥25 modelos de qualidade no lançamento; importar = copiar para a organização como template editável.
- **S02.4** (2) Como Gestor, quero duplicar e arquivar templates. *Aceite:* RN-C06.

## E03 — Agendamento (8 pts)

- **S03.1** (5) Como Gestor, quero agendar um template com recorrência e janela por turno, para o sistema cobrar a execução no momento certo. *Aceite:* RN-D01–D04; UI de recorrência com preview das próximas 7 ocorrências; janela cruzando meia-noite; datas de pausa.
- **S03.2** (3) Como sistema, quero materializar execuções 48h à frente e transicionar estados por job, para os prazos valerem sem depender de acesso. *Aceite:* RN-D04, RN-D05; job idempotente (re-execução não duplica instância); testes de fuso (RN-B03) cobrindo DST.

## E04 — Execução mobile offline-first (21 pts) ⚠️ maior risco técnico

- **S04.1** (3) Como Operador, quero ver minha fila do turno (disponíveis, em andamento, atrasadas), para saber o que fazer agora. *Aceite:* ordenação por urgência de janela; assumir/liberar (RN-E01).
- **S04.2** (8) Como Operador, quero executar o checklist inteiro offline — responder, fotografar, assinar, concluir — com sync automático ao voltar a rede. *Aceite:* RN-E02, E04, E06, E07, E09; fila local persistente (IndexedDB) sobrevive a fechar o navegador; indicador visual de estado de sync por execução; upload de fotos com retry exponencial.
- **S04.3** (5) Como sistema, quero resolver conflitos de sync sem perder dados. *Aceite:* RN-E08; mutações idempotentes por UUID de cliente; teste automatizado dos 5 cenários de conflito mapeados no doc 05 §6.
- **S04.4** (3) Como Operador, quero itens com alvos de toque grandes, foto em 1 toque e progresso visível, para executar com uma mão na cozinha. *Aceite:* alvos ≥48px; câmera direto do item; barra de progresso; funciona com luvas finas (sem gestos de precisão).
- **S04.5** (2) Como Gestor, quero iniciar execução avulsa. *Aceite:* RN-D07.

## E05 — Não-conformidades (8 pts)

- **S05.1** (3) Como sistema, quero abrir NC automática para item crítico reprovado. *Aceite:* RN-G01, G02; NC nasce vinculada ao item com evidências.
- **S05.2** (3) Como Gestor, quero atribuir responsável/prazo e acompanhar o fluxo até verificação. *Aceite:* RN-G03–G06; fila "minhas NCs" para Operador.
- **S05.3** (2) Como Gestor, quero ver NCs vencidas destacadas e ser notificado. *Aceite:* RN-G07, RN-H02.

## E06 — Dashboard e relatórios (13 pts)

- **S06.1** (5) Como Admin multi-unidade, quero painel consolidado (conformidade, pontualidade, NCs por unidade, ranking), para agir onde está pior. *Aceite:* métricas de RN-E10; filtros por período/unidade/setor; drill-down até a execução individual.
- **S06.2** (3) Como Gestor, quero o detalhe imutável de uma execução (respostas, fotos, assinatura, tempos, retificações), para auditar qualquer registro. *Aceite:* RN-E05, E06; visualização de flag `sync_tardio`.
- **S06.3** (3) Como Admin, quero exportar execução individual e histórico do período em PDF, para atender fiscal/auditoria. *Aceite:* PDF com identidade da organização, fotos, assinaturas, hash de integridade no rodapé; geração assíncrona com link por e-mail quando >50 execuções.
- **S06.4** (2) Como Gestor, quero receber o resumo diário. *Aceite:* RN-H02 (resumo 07:00, fuso da unidade).

## E07 — Notificações (5 pts)

- **S07.1** (3) Como usuário, quero push/e-mail nos eventos do meu papel com preferências configuráveis. *Aceite:* RN-H01–H03; web push com VAPID; opt-in explícito.
- **S07.2** (2) Como usuário, quero central de notificações in-app. *Aceite:* lida/não lida; link direto ao recurso.

## E08 — Planos e billing (8 pts)

- **S08.1** (5) Como Admin, quero assinar/trocar plano com cartão de forma self-service. *Aceite:* Stripe Checkout + Customer Portal; RN-I01, I03, I04; webhooks idempotentes de ciclo de vida.
- **S08.2** (3) Como sistema, quero aplicar limites do plano server-side com estados de degradação. *Aceite:* RN-I02, I03, I05, I06; testes de cada transição (trial→free, pago→inadimplente→leitura).

## E09 — Ferramenta gratuita pública + SEO (8 pts)

- **S09.1** (5) Como visitante, quero gerar um checklist do meu segmento e baixar PDF sem login. *Aceite:* RN-K01, K02; conversão para conta importa o checklist como template.
- **S09.2** (3) Como visitante vindo do Google, quero páginas de modelo indexáveis por segmento×tarefa. *Aceite:* RN-K03; SSG; conteúdo HTML completo; metadados/schema.org; sitemap.

## E10 — Conformidade e conta (5 pts)

- **S10.1** (3) Como Admin, quero export completo dos dados e exclusão de conta. *Aceite:* RN-J02; ZIP assíncrono.
- **S10.2** (2) Como Admin, quero pseudonimizar ex-funcionário. *Aceite:* RN-J04.

**Total estimado: 102 pts** (capacidade e calendário no doc 08).

---

## Requisitos não-funcionais

| ID | Requisito | Alvo verificável |
|---|---|---|
| NFR-01 | **Offline** | Execução completa de checklist sem rede; sync automático em ≤30s após reconexão; fila local sobrevive a restart do dispositivo. |
| NFR-02 | Performance percebida | p95: fila do operador < 1,5s (3G rápido); interação item-a-item < 100ms (local). Dashboard p95 < 2,5s. |
| NFR-03 | PWA | Instalável (manifest + SW); Lighthouse PWA ≥ 90; **funciona em Chrome Android ≥ 100 e navegadores desktop atuais. iOS/Safari fora de escopo no MVP** (doc 10). |
| NFR-04 | Disponibilidade | 99,5% mensal na API (arquitetura simples, sem SLA enterprise); página de status. |
| NFR-05 | Segurança | OWASP ASVS nível 1; isolamento de tenant testado (suite dedicada de testes de autorização cross-tenant); rate limiting; argon2id; TLS obrigatório. |
| NFR-06 | Privacidade | LGPD/GDPR conforme RN-J; DPA padrão publicado; cookies só essenciais + analytics sem PII (self-hosted). |
| NFR-07 | Auditabilidade | RN-J01 completa; export de execução com hash SHA-256 verificável. |
| NFR-08 | i18n | PT-BR e EN desde o MVP; todas as strings externalizadas; datas/números por locale; fuso por unidade (RN-B03). |
| NFR-09 | Acessibilidade | WCAG 2.1 AA nas telas de execução (o chão de loja tem diversidade real de visão/motricidade); foco visível; contraste ≥ 4,5:1. |
| NFR-10 | Custo | Infra ≤ US$80/mês até 200 organizações ativas (ver doc 05 §8). |
| NFR-11 | Backup/DR | Backup diário do Postgres com PITR; RPO 24h, RTO 4h; fotos versionadas no S3. |
| NFR-12 | Observabilidade | Logs estruturados, error tracking (Sentry self-hosted ou free tier), métrica de fila de jobs e de taxa de falha de sync. |
