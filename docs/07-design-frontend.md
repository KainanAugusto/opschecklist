# 07 — Design & Frontend

## 1. Fundamento: o mundo do assunto

O OpsChecklist vive no mundo do **turno**: cozinhas às 5h da manhã, pranchetas com folhas plastificadas, relógio de ponto, sinalização de segurança, azulejo branco de cozinha industrial, bobina de impressora térmica. O design nasce desses materiais — não de um template de SaaS.

Duas verdades de contexto mandam em tudo:
1. **A tela do operador é usada em pé, com uma mão, luva úmida e pressa.** Densidade baixa, alvos gigantes, zero precisão exigida.
2. **A tela do gestor é uma prancheta de parede digital.** Densidade alta, escaneável de relance: "o que está verde, o que está vermelho, o que está atrasado".

Risco estético assumido: tratar o produto com a linguagem gráfica de **sinalização industrial e registro de ponto** (tipografia condensada de placa, carimbos monoespaçados de hora) em vez da suavidade genérica de SaaS. É um produto sobre prova e disciplina — o visual deve parecer *oficial*, quase burocrático no bom sentido, e caloroso apenas onde há gente (nomes, fotos, conquistas do turno).

## 2. Tokens

### Paleta ("cores de operação" — semânticas primeiro, decorativas nunca)

| Token | Hex | Uso |
|---|---|---|
| `azulejo` | `#F3F6F5` | Superfície base (branco-azulejo frio — deliberadamente **não** é creme quente) |
| `loza` | `#FFFFFF` | Cartões/"folhas" sobre o azulejo |
| `tinta` | `#182830` | Texto primário, chrome (grafite-ardósia de carimbo) |
| `aco` | `#5A6E79` | Texto secundário, bordas, ícones inativos (aço legível: AA em texto) |
| `conforme` | `#146B3E` | **Marca = a cor de "feito"**. Pass, CTAs primários, brand |
| `reprova` | `#B23122` | Falha, NC crítica |
| `janela` | `#8F6200` | Atenção como **texto/ícone/borda** (âmbar-ocre legível: AA) |
| `janela-forte` | `#E0A020` | Atenção como **fita/fill sólido** (faixa de turno) — sempre com tinta escura fixa |
| `turno-escuro` | `#0F1B21` | Superfície do dark mode (cozinha às 5h — dark mode é requisito de operação, não estética) |

Tese de cor: **a marca é o verde de conformidade**. O produto inteiro existe para levar o dia ao verde; o verde só aparece quando algo está certo ou leva a certo — nunca como decoração de fundo. Gráficos e dashboards usam apenas estes semânticos + neutros (nada de paleta arco-íris).

### Tipografia

| Papel | Fonte | Por quê |
|---|---|---|
| Display / números de painel | **Archivo** (Black/SemiExpanded) | DNA de sinalização/grotesca de placa industrial; títulos curtos em caixa-alta com tracking largo funcionam como placas de setor |
| Corpo / UI | **IBM Plex Sans** | Utilitária com credibilidade técnica, excelente em PT, ótima em telas ruins; deliberadamente não-Inter |
| Carimbos de hora / dados / IDs | **IBM Plex Mono** | Todo timestamp do sistema é composto em mono — o "registro de ponto" como voz tipográfica |

Escala: base 16px; operador usa base 18px. Números de dashboard em Archivo tabular gigante com rótulo pequeno em caixa-alta `aco`.

### Forma e materialidade
- Raio 6px (folhas), 999px só em pills de status. Sombras quase nulas — hierarquia por borda `aco/20%` e camadas de cor, como papel sobre azulejo.
- Divisores pontilhados (perfuração de bobina térmica) em recibos/exports.

## 3. Assinatura visual: o carimbo

**Elemento memorável único:** toda execução concluída recebe um **carimbo** — selo retangular levemente rotacionado (−2°), borda dupla, em Plex Mono:

```
┌──────────────────────────┐
│  CONCLUÍDO · 06:47       │
│  Jean A. — Cozinha       │
│  14/07 · 18/18 conformes │
└──────────────────────────┘
```

- Verde `conforme` quando 100%; `janela` com contagem de reprovas quando parcial; `reprova` em execução perdida ("NÃO EXECUTADO").
- Ao concluir, o carimbo **estampa** na tela (escala 1.15→1 com leve rotação, 250ms, um único momento orquestrado de motion do app; desativado sob `prefers-reduced-motion`).
- O carimbo é o mesmo artefato na tela, no PDF de auditoria e no e-mail de resumo — a identidade viaja com a prova.

Todo o resto do motion é discreto (transições de 120–150ms). A ousadia mora no carimbo; o entorno é disciplinado.

## 4. Conceitos de layout

### App do operador (mobile, offline) — "a prancheta"
```
┌─────────────────────────┐
│ TURNO DA MANHÃ  ● offline│  ← barra de turno: nome do turno + estado de sync SEMPRE visível
│ ▓▓▓▓▓▓░░░░  06:00–09:00 │  ← faixa do turno: tempo restante da janela
├─────────────────────────┤
│ ▢ Abertura da Cozinha   │
│   18 itens · até 09:00  │  ← folha: 1 checklist = 1 cartão grande
│   [ COMEÇAR ]           │
├─────────────────────────┤
│ ✓ Câmaras Frias  ┌carimbo┐
└─────────────────────────┘
```
Execução: um item por bloco, resposta em botões gigantes (SIM/NÃO ocupam a largura), câmera em 1 toque, progresso persistente no topo. Nada abaixo de 48px de alvo.

### Painel do gestor (desktop/tablet) — "o quadro de parede"
Grade unidades × dia com blocos de status (verde/âmbar/vermelho/cinza), números Archivo gigantes de conformidade e pontualidade, coluna fixa de NCs vencidas. Escaneável a 2 metros de distância, como o quadro que substitui.

### Site público + gerador — "a folha viva"
Hero é **o próprio gerador funcionando**: um checklist editável em tela (não screenshot, não headline com número gigante). O visitante edita, baixa o PDF, e o carimbo d'água apresenta a marca. Páginas de template (RN-K03) renderizam o checklist real em HTML com o mesmo componente do app.

## 5. Estados críticos de UX (offline é UX, não infra)

| Estado | Tratamento |
|---|---|
| Offline | Pill `● offline` na barra de turno + folhas mostram "salvo no aparelho"; **nunca** modal bloqueante. Tudo continua clicável. |
| Sincronizando | Pill pulsa; por-execução: relógio pequeno vira ✓ ao confirmar no servidor. |
| Foto pendente de upload | Miniatura com canto marcado; some sozinho; após 72h vira aviso ao gestor (doc 05 §6.5). |
| Conflito (execução tomada por outro) | Folha explica em linguagem de gente: "Márcia concluiu este checklist às 07:12. Suas respostas foram guardadas para o gestor." |
| Janela fechando | Faixa do turno fica `janela` aos 60 min finais; push RN-H02. |
| Vazio (dia sem pendências) | "Turno em dia." + carimbo verde do dia — o vazio é a recompensa. |

## 6. Voz e escrita

- PT e EN com o mesmo registro: frases curtas, verbo no botão exatamente igual ao resultado ("Concluir checklist" → carimbo "CONCLUÍDO").
- Nunca jargão de sistema: "salvo no aparelho" (não "persistido em cache local"); "sem internet agora" (não "erro de rede").
- Erros dizem o que aconteceu e o que fazer, sem desculpas: "A janela deste checklist fechou às 09:00. Fale com seu gestor para reabrir como avulso."
- Sentence case em tudo, exceto placas (títulos de setor/turno) e carimbos, que são CAIXA-ALTA por identidade.

## 7. Acessibilidade e qualidade de base

- WCAG 2.1 AA nas telas de execução (NFR-09); todo token de **texto** atinge ≥ 4,5:1 sobre `loza`/`azulejo` e sobre `turno-escuro` (ex.: `conforme` #146B3E ≈ 6,6:1 e `janela` #8F6200 ≈ 5,4:1 sobre branco). A cor semântica **nunca** é a única codificação — sempre ícone+texto. Âmbar não pode ser fita vívida e texto legível ao mesmo tempo: `janela` (ocre) é para texto/ícone/borda; `janela-forte` (âmbar) só para fita/fill sólido, sempre com tinta escura fixa (`#182830`) nos dois temas.
- Foco visível (anel 2px `tinta`/`loza` conforme o modo); navegação por teclado no admin; `prefers-reduced-motion` remove a estampada do carimbo (aparece estático).
- Dark mode (`turno-escuro`) com os mesmos tokens semânticos reequilibrados; ativado por sistema e por toggle (cozinha escura de madrugada, salão claro à tarde).
- Orçamento de performance: JS inicial da rota de execução < 200KB gzip; fontes com `font-display: swap` e subset latino.

## 8. Implementação (`packages/ui`)

- Tailwind com preset dos tokens acima (CSS variables por tema) + componentes headless (Radix) estilizados no design system próprio — **não** usar shadcn default look para não herdar a estética genérica.
- Componentes nucleares: `Folha` (card), `Carimbo`, `FaixaDeTurno`, `ItemChecklist` (todos os tipos RN-C02), `PillStatus`, `NumeroDePainel`, `AssinaturaCanvas`.
- Storybook com casos de estado offline/conflito/janela — os estados do §5 são stories obrigatórias, não afterthought.
