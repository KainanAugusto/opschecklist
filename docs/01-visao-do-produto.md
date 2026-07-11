# 01 — Visão do Produto

## 1. Declaração de visão

> **Para** negócios com operação física e procedimentos repetitivos (restaurantes, hotéis, clínicas, oficinas, pequenas fábricas)
> **que** hoje controlam limpeza, abertura, fechamento, manutenção e segurança em checklists de papel ou planilhas,
> **o OpsChecklist** é um sistema de checklists operacionais digitais
> **que** registra quem executou, quando, com evidência fotográfica, e transforma falhas em ações corretivas rastreáveis —
> **diferentemente de** SafetyCulture/iAuditor (caro, complexo, cobrado por usuário, feito para enterprise) e do papel (invisível, inauditável),
> **nosso produto** instala-se sozinho em 10 minutos, funciona **offline** no celular de qualquer funcionário e custa um preço fixo por unidade.

**One-liner:** *"O quadro de checklists da sua operação, saindo do papel — com prova de execução."*

## 2. O problema

Toda operação física roda sobre procedimentos: abrir a cozinha, calibrar equipamento, checar temperatura das câmaras frias, limpar quartos, inspecionar EPIs. Hoje isso vive em folhas plastificadas e pranchetas. As consequências:

1. **Ninguém sabe se foi feito.** Assinatura no papel não prova execução — prova que alguém assinou.
2. **Não há evidência.** Fiscal sanitário, auditoria da franquia ou cliente corporativo pedem histórico; a empresa não tem.
3. **Falha não vira ação.** O freezer que marcou -12 °C em vez de -18 °C fica anotado num papel que ninguém lê; o estoque estraga na semana seguinte.
4. **Gestor multi-unidade voa cego.** O dono de 3 restaurantes não tem como comparar conformidade entre lojas sem visitar cada uma.

A dor é **diária** (múltiplos turnos), **cara** (multa sanitária, perda de estoque, perda de bandeira de franquia) e **universal** (o restaurante de Curitiba e o de Lisboa têm o mesmo checklist de abertura).

## 3. Personas

### P1 — Dono/Gestor (comprador e admin) — "Ricardo, 42, dono de 2 restaurantes"
- Decide sozinho, paga com cartão da empresa, não agenda call de vendas.
- Quer saber de longe: *"as lojas abriram direito hoje?"*. Vive no dashboard e nas notificações.
- Tolerância zero para setup complexo. Se não configurar tudo num domingo à noite, desiste.

### P2 — Encarregado de turno (usuário-chave) — "Márcia, 35, gerente de salão"
- Distribui e cobra os checklists do turno. Trata as não-conformidades.
- Usa o próprio celular **Android**; a internet do salão cai toda semana → **offline é requisito, não feature**.

### P3 — Operador (executor) — "Jean, 22, auxiliar de cozinha"
- Executa 2–5 checklists por turno num celular **Android** (às vezes compartilhado) com a mão molhada/enluvada.
- Não tem e-mail corporativo → **login por PIN em modo quiosque** no tablet **Android** da loja.
- Precisa de zero treinamento: itens grandes, sim/não, tirar foto, pronto.

## 4. Jobs-to-be-done

| Quando... | Quero... | Para... |
|---|---|---|
| abro a loja às 6h sem internet | executar o checklist de abertura no celular | não depender do papel nem do Wi-Fi |
| um item crítico falha (temperatura fora da faixa) | que vire uma pendência com responsável e prazo | a falha não morrer no papel |
| o fiscal/auditor da franquia chega | exportar o histórico de execução em PDF | provar conformidade em minutos |
| gerencio 3 unidades | comparar conformidade e atrasos por loja num painel | agir onde está pior sem visitar |
| contrato um funcionário novo | que ele execute checklists no primeiro dia sem treinamento | não depender de tribal knowledge |

## 5. Panorama competitivo

| Concorrente | Preço | Fraqueza que exploramos |
|---|---|---|
| **SafetyCulture (iAuditor)** | ~US$24/usuário/mês | Cobrança **por usuário** inviabiliza operação com 20 funcionários de chão (US$480/mês). Complexo, enterprise-first, onboarding assistido. |
| **Jolt** | ~US$89+/loja/mês, contrato | Caro, vendas por demo, foco EUA food service. Sem PT-BR. |
| **Xenia, MeazureUp** | US$49–99/loja | Meio de mercado EUA; onboarding com CS; sem offline robusto; sem PT-BR. |
| **Papel + prancheta** | "grátis" | O verdadeiro concorrente. Invisível, inauditável, mas familiar. Nosso free tier + gerador de PDF existe para vencê-lo por substituição gradual. |
| **Google Forms/Sheets** | grátis | Sem agendamento, sem offline, sem foto decente, sem NC, sem visão multi-unidade. Quebra com >1 unidade. |

**Posicionamento:** *o anti-enterprise.* Preço fixo por unidade (usuários ilimitados no plano pago), self-service total, offline-first, bilíngue PT/EN desde o dia 1. Ganhamos onde iAuditor é overkill e o papel é vergonha.

## 6. Escopo do MVP (e não-escopo)

**MVP (o que precisa existir para a primeira venda):**
1. Onboarding self-service: criar conta → empresa → unidade → convidar equipe (e-mail ou PIN).
2. Templates de checklist (itens: sim/não, múltipla escolha, número com faixa, texto, foto obrigatória) + biblioteca de modelos prontos por segmento.
3. Agendamento com recorrência (diário/turnos/semanal/mensal) e janela de execução.
4. Execução mobile-first **offline** (PWA), com foto, assinatura de conclusão e sync automático.
5. Não-conformidade automática em item crítico reprovado → ação corretiva com responsável e prazo.
6. Dashboard por unidade: taxa de conformidade, execuções no prazo/atrasadas/perdidas, NCs abertas.
7. Exportação de execução e de histórico em PDF.
8. Billing self-service (Stripe) com trial de 14 dias + free tier permanente.
9. Ferramenta gratuita pública: gerador de checklist + export PDF (motor do funil, doc 09).

**Não-escopo do MVP (backlog explícito, não prometido):**
- Apps nativos (o PWA cobre; loja de apps fica para fase 2 via TWA/wrapper se houver demanda — doc 10).
- **Suporte a iOS/iPhone** (alvo é Web + Android; iOS entra em fase 2 sob gatilho — doc 10).
- Integrações (API pública fica para plano Pro pós-MVP).
- Sensores/IoT (temperatura automática etc.).
- Fluxos de aprovação multi-nível, treinamentos, escala de funcionários.
- White-label / franqueadora enterprise.

## 7. Modelo de negócio e pricing

Cobrança **por unidade (local físico), não por usuário** — é a cunha competitiva contra iAuditor.

| Plano | Preço | Limites | Para quem |
|---|---|---|---|
| **Free** | US$0 | 1 unidade, 3 checklists ativos, 5 usuários, histórico de 7 dias, sem PDF de histórico | Substituir o papel; provar valor |
| **Starter** | US$29/mês por unidade | Checklists e usuários ilimitados, histórico 12 meses, NCs, PDF, notificações | Operação de 1–2 unidades |
| **Pro** | US$49/mês por unidade (com desconto progressivo multi-unidade) | Tudo do Starter + histórico ilimitado, dashboard multi-unidade consolidado, relatórios agendados, API (pós-MVP) | Multi-unidade / franquias |

- Trial de 14 dias do Pro sem cartão. Anual com 2 meses grátis.
- Âncora de valor: uma multa sanitária ou uma perda de câmara fria paga anos de assinatura.

## 8. Métricas

**North Star:** **execuções de checklist concluídas por semana** (mede uso real, não vaidade).

| Métrica | Meta 6 meses pós-lançamento | Meta 12 meses |
|---|---|---|
| Visitas orgânicas/mês (ferramenta grátis + templates) | 5.000 | 25.000 |
| Contas criadas/mês | 150 | 600 |
| Conversão free→pago (90 dias) | ≥ 3% | ≥ 5% |
| MRR | US$1.500 | US$8.000 |
| Churn mensal (contas pagas) | < 6% | < 4% |
| Ativação (1º checklist executado em 7 dias) | ≥ 40% | ≥ 55% |

**Definição de ativação:** conta que criou ≥1 checklist, ≥1 agendamento e teve ≥1 execução concluída por um usuário diferente do admin nos primeiros 7 dias. É o melhor preditor de conversão e a métrica que o onboarding inteiro otimiza.
