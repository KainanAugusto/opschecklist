# 09 — Go-to-Market

Canal único de aquisição: **conteúdo + SEO programático alimentando a ferramenta gratuita**, que converte para conta Free, que converte para pago pelo limite de histórico (RN-I02). Sem tráfego pago, sem vendas outbound — por decisão de modelo (doc 00 C5/C6), não por falta de opção.

## 1. O funil, ponta a ponta

```
Busca ("checklist de abertura de restaurante")
  → Página de template (HTML indexável, RN-K03)
    → Gerador: edita o checklist na hora, sem login (RN-K01)
      → Baixa PDF (com marca discreta)                    [valor imediato, custo zero]
        → "Salvar meu checklist" → conta Free (RN-K02)    [o checklist vira template importado]
          → Wizard: agenda + convida 1 funcionário        [ativação, doc 01 §8]
            → 7 dias de execução → histórico some (RN-I02)
              → Upgrade Starter                            [conversão]
                → 2ª unidade → Pro                         [expansão]
```

**Princípio do funil:** cada etapa entrega valor completo antes de pedir qualquer coisa. O PDF é útil sem conta; a conta é útil sem cartão; o cartão só aparece quando o histórico já é valioso demais para perder.

## 2. SEO programático: a biblioteca de templates

Matriz **segmento × tarefa × idioma**. Cada célula = página estática (SSG) com o checklist completo em HTML, texto de contexto original (200–400 palavras, escrito, não gerado em massa), FAQ e o gerador embutido.

- **Segmentos (lançamento):** restaurante, cafeteria/padaria, hotel/pousada, clínica/consultório, oficina mecânica, academia, pet shop, indústria/fábrica, loja de varejo, food truck.
- **Tarefas:** abertura, fechamento, limpeza, segurança alimentar/APPCC, manutenção preventiva, recebimento de mercadoria, housekeeping, inspeção de EPI, onboarding de funcionário.
- **Idiomas:** PT-BR e EN — ~10×9×2 ≈ **180 páginas potenciais**; lançar com as 50 melhores (25 por idioma), crescer 10/semana.

Exemplos de alvo long-tail (baixa concorrência, intenção perfeita):
- PT: "checklist de abertura de restaurante", "checklist limpeza cozinha industrial", "checklist housekeeping hotel pdf", "planilha checklist APPCC"
- EN: "restaurant opening checklist template", "hotel housekeeping checklist pdf", "kitchen closing checklist", "gym cleaning checklist template"

**Regra de qualidade:** página que não mereceria existir sem o SEO não entra. Cada template é revisado por olhos que conhecem o segmento (design partners ajudam).

## 3. Conteúdo de suporte (1 post/quinzena, sem fábrica de conteúdo)

Pilares: (a) guias operacionais por segmento ("como montar o manual de abertura do seu restaurante"); (b) conformidade prática ("o que o fiscal da vigilância olha primeiro"); (c) casos com números dos design partners. Cada post linka 3+ templates. Os vídeos de review de sprint (doc 08 §3) viram changelog público e material de rede.

## 4. Ciclo de vida (e-mails transacionais — SES, sem ferramenta de marketing paga)

| Gatilho | Mensagem |
|---|---|
| Conta criada, wizard incompleto (24h) | "Seu checklist está pronto para a primeira execução — falta agendar." |
| Ativação completa | Parabéns + como instalar o app na tela inicial do celular da equipe (PWA) |
| 5º dia de uso Free | "Seu histórico começa a expirar em 2 dias" — a mensagem de conversão central |
| Trial dia 10 | Resumo do que a conta acumulou (execuções, fotos, NCs) — perda concreta, não features |
| Execução perdida 3× na semana | Dica de operação (janela mal configurada? turno sem responsável?) — retenção via sucesso do cliente, automatizada |

## 5. Pricing: regras de experimento

Preços do doc 01 §7 são hipótese. Regras: nunca mudar preço de cliente existente sem grandfathering de 12 meses; testar anual-first no checkout após 20 clientes pagos; se conversão free→pago <1% no mês 4, o experimento nº1 é encurtar histórico Free de 7→3 dias (aumenta a dor) **antes** de mexer em preço.

## 6. Lançamento (M4, doc 08)

1. **Soft launch (2 semanas antes):** beta aberto anunciado nos grupos onde o ICP vive — grupos de Facebook/WhatsApp de donos de restaurante e hotelaria (PT), r/restaurantowners, r/KitchenConfidential, comunidades de franquia (EN). Regra de participação: responder dúvidas reais primeiro, linkar template (não o produto) depois.
2. **Product Hunt + Indie Hackers (EN)** no dia do launch com a ferramenta gratuita como manchete (ferramenta grátis performa melhor que SaaS pago em PH).
3. **PT:** post detalhado de bastidores (build in public) — comunidades dev/indie BR amplificam, e donos de negócio chegam pelo Google depois.
4. Meta do mês de lançamento: 1.000 visitas, 100 contas, 10 ativações, 3 pagantes. Metas de 6/12 meses no doc 01 §8.

## 7. O que deliberadamente NÃO fazer no ano 1

Tráfego pago (unit economics não fecham a $29), vendas outbound, programa de afiliados, marketplace de templates de terceiros (RN-K03 exige curadoria própria), tradução além de PT/EN, eventos/feiras. Cada um desses é uma armadilha de foco para um fundador solo — revisitar apenas com MRR > US$5k e churn < 5%.
