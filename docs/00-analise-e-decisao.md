# 00 — Análise Comparativa e Decisão

**Data da decisão:** 2026-07-10
**Decisão:** Construir o **OpsChecklist**.
**Runner-up:** ComplianceHub (condições de revisita no fim deste doc).

---

## 1. Critérios de avaliação

Os seis critérios definidos como inegociáveis, com pesos que refletem o contexto real: **fundador solo, sem equipe de vendas, sem verba de marketing, desenvolvimento em tempo parcial**.

| # | Critério | Peso | Por que este peso |
|---|----------|------|-------------------|
| C1 | Problema recorrente (uso diário/semanal) | 20% | Uso diário = hábito = retenção. Ferramenta de uso esporádico exige reaquisição constante do cliente. |
| C2 | Retenção estrutural (custo de troca alto) | 20% | Solo founder não sobrevive a churn alto; o produto precisa virar "sistema de registro" da operação. |
| C3 | Baixo custo computacional | 15% | Margem precisa ser >90% desde o cliente #1; infra pesada mata o modelo a US$29–49/mês. |
| C4 | Mercado global | 15% | TAM restrito ao Brasil limita teto e concentra risco regulatório/cambial. |
| C5 | Onboarding 100% self-service | 15% | Sem equipe de suporte/CS. Se o cliente precisar de call para ativar, o modelo quebra. |
| C6 | SEO / marketing de conteúdo viável | 15% | Único canal de aquisição sustentável a custo zero para solo founder. |

Critério eliminatório adicional (não pontuado, aplicado como corte): **concorrência com produto gratuito dominante ou incumbente barato** — se existe alternativa grátis "boa o suficiente", o funil freemium não converte.

---

## 2. Matriz de pontuação (0–5 por critério, ponderada)

| Projeto | C1 Recorrência | C2 Retenção | C3 Custo infra | C4 Global | C5 Self-service | C6 SEO | **Total** |
|---|---|---|---|---|---|---|---|
| **OpsChecklist** | 5 | 5 | 5 | 5 | 4 | 5 | **4,85** |
| ComplianceHub | 4 | 5 | 2 | 4 | 3 | 4 | **3,75** |
| PolicyHub | 3 | 4 | 5 | 3 | 4 | 5 | **3,95** |
| VendorAudit | 2 | 4 | 5 | 4 | 4 | 3 | **3,55** |
| ClinicForms | 4 | 4 | 4 | 2 | 4 | 4 | **3,70** |
| PermitFlow | 3 | 5 | 4 | 1 | 3 | 5 | **3,50** |
| FormFlow | 4 | 4 | 4 | 5 | 5 | 2 | **3,95** ⚠️ |
| AssetVault | 2 | 4 | 5 | 4 | 4 | 3 | **3,55** ⚠️ |
| SEO Content Inventory | 4 | 4 | 1 | 5 | 5 | 3 | **3,65** ⚠️ |
| Changelog Studio | 3 | 3 | 5 | 5 | 5 | 3 | **3,90** ⚠️ |

⚠️ = reprovado no critério eliminatório de concorrência (detalhado abaixo), independentemente da nota.

---

## 3. Racional de eliminação, projeto a projeto

### Eliminados pelo critério de concorrência

- **FormFlow** — o mercado de form builders é o mais brutal do SaaS: Google Forms é grátis, **Tally é grátis e ilimitado** no free tier, Jotform e Typeform têm marca e SEO consolidados há uma década. "Concorrente barato do Typeform" já existe (Tally, Youform) e é gratuito. Não há espaço para o funil proposto.
- **AssetVault** — **Snipe-IT é open-source e gratuito**, AssetTiger é gratuito até 250 ativos. O comprador desse nicho é exatamente o perfil que procura solução grátis. QR code não é diferencial (todos têm).
- **SEO Content Inventory** — Screaming Frog (grátis até 500 URLs), Ahrefs/Semrush já incluem site audit na assinatura que o público-alvo **já paga**. Pior: viola C3 — crawler com Playwright renderizando milhares de páginas é a infra mais cara da lista junto com ComplianceHub, e cresce linearmente com o uso do cliente.
- **Changelog Studio** — TAM pequeno, disposição a pagar baixa (GitHub Releases é grátis, Canny/Beamer cobrem o topo do mercado), e é o tipo de produto que o próprio cliente (dev) constrói em um fim de semana. Retenção sobrestimada: startup que morre cancela.

### Eliminados por falhar em critério estrutural

- **PermitFlow** — falha fatal em **C4 (global)**: aprovação em prefeitura é um problema brasileiro com regras municipais. O produto real não é software, é **curadoria de dados regulatórios de 5.570 municípios** — um custo operacional permanente e crescente que contradiz C5 e C3. A dor é real e o SEO seria ótimo, mas é o projeto errado para um fundador solo sem equipe de conteúdo jurídico.
- **VendorAudit** — cadência **mensal/trimestral**, não diária (C1=2). Avaliação de fornecedor é ritual periódico; entre ciclos, ninguém abre o sistema. Retenção boa no papel, engajamento baixo na prática — combinação clássica de churn "silencioso" na renovação anual.
- **ClinicForms** — esbarra em **dados sensíveis de saúde** (LGPD art. 11, e HIPAA se for global — o que contradiz C4: cada país tem regime próprio para dado de saúde). Validade jurídica de assinatura "Canvas + hash" para consentimento clínico é frágil. Para fundador solo, o risco regulatório não compensa.
- **PolicyHub** — segundo melhor score limpo. Boa margem, bom SEO. Mas: (a) uso real é **esporádico** — política se publica uma vez e se aceita uma vez por funcionário; C1 real é 2, não 3; (b) o funil de templates gratuitos atrai tráfego que quer o template, não o software; conversão de template-hunter em assinante é notoriamente baixa; (c) Trainual, AlignOps e dezenas de HR-tech já empacotam isso como feature.

### O confronto final: OpsChecklist vs ComplianceHub

O ComplianceHub tem o maior teto teórico (vira repositório documental da empresa = lock-in máximo), mas perde no confronto por quatro razões objetivas:

| Dimensão | OpsChecklist | ComplianceHub |
|---|---|---|
| **Custo de infra** | Postgres + S3 + Redis. Fotos são o único storage relevante. ~US$30–60/mês até centenas de clientes. | OCR (CPU-intensivo) + **OpenSearch (cluster mínimo ~US$50–150/mês parado)** + fila de indexação + storage de documentos. Viola C3. |
| **Funil gratuito** | Gerar checklist em PDF: zero fricção, zero confiança exigida. | "Envie um ZIP com seus documentos de compliance para um site desconhecido" — barreira de confiança máxima **exatamente para o público mais sensível a isso**. |
| **Tempo até MVP vendável** | ~4 meses part-time. Escopo de MVP genuinamente pequeno. | 7–9 meses: OCR, busca, permissões granulares e versionamento são todos pré-requisitos da primeira venda. |
| **Ciclo de venda** | Dono do restaurante decide sozinho em 1 dia. | Empresa de 10–200 funcionários envolve TI/jurídico/gestão — ciclo de semanas, pede call. Viola C5. |
| **Frequência de uso** | 2–10 execuções **por dia por unidade**. | Consulta semanal; picos em auditoria. |

**Sobre os scores originais (9,9 vs 9,8):** o 9,9 do ComplianceHub subestima o custo/complexidade da própria stack listada (Tesseract + OpenSearch + BullMQ + workers) contra o critério declarado de "baixo custo computacional". Reponderando com os critérios explícitos, o OpsChecklist vence com folga.

---

## 4. Riscos da escolha (e por que são aceitáveis)

| Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|
| SafetyCulture (iAuditor) desce para o segmento PME com plano barato | Média | Alto | Posicionamento anti-enterprise: setup em 10 min, preço fixo por unidade (não por usuário — crítico para operação com 20 funcionários de chão), PT-BR nativo desde o dia 1. iAuditor cobra por usuário, o que o torna caro exatamente para o nosso ICP. |
| Offline-first (PWA + sync) é a peça técnica mais arriscada do escopo | Média | Médio | Arquitetura de sync definida ANTES do MVP (doc 05); escopo offline restrito à execução de checklist (não à administração); spike técnico no Sprint 1. |
| PME de food service tem churn natural alto (negócios fecham) | Alta | Médio | Precificação por unidade barata o suficiente para multi-unidade (franquias) ser o motor de expansão; NRR compensa churn de ponta. |
| Free tier canibaliza o pago | Baixa | Médio | Free limita **acompanhamento** (histórico 7 dias, 1 unidade), não criação. O valor pago é o registro histórico — exatamente o que o free não dá. |

## 5. Condições de revisita da decisão

Reavaliar a escolha (possivelmente pivotar para ComplianceHub) se, após 6 meses do lançamento:
1. Conversão free→pago < 1% **e** tráfego orgânico < 3.000 visitas/mês (funil invalidado); ou
2. Churn mensal > 8% sustentado por 3 meses (retenção estrutural invalidada); ou
3. Um incumbente lançar oferta funcionalmente idêntica a < US$20/mês com offline.

Fora dessas condições, **não re-litigar a decisão** — o custo de trocar de projeto no meio é maior que o delta de potencial entre os dois finalistas.
