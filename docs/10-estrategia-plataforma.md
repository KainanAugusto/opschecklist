# 10 — Estratégia de Plataforma (Web vs Mobile vs Híbrido)

**Decisão:** Web (desktop/responsivo) + **Android via PWA offline-first**. **iOS fora de escopo no MVP.** App nativo **não** no MVP — apenas aposta condicional de Fase 2/3, via TWA/Capacitor de código único, disparada por métrica.

Este documento fundamenta e detalha o ADR-1 (doc 05 §5). Escopo de plataforma firmado em 2026-07-10.

---

## Racional em uma frase

O **gestor (P1) é 100% web** e o **operador de campo (P2/P3) roda em Android via PWA**, onde o stack offline é completo e sem ressalvas; nenhum requisito exige capacidade que só exista em nativo, e o perfil fundador-solo + funil por SEO (não por app store) torna o custo de app nativo desproporcional ao valor incremental. Cortar iOS remove o único ponto onde nativo tinha vantagem material.

## 1. Mercado e público (ancorado nas personas do doc 01 §3)

| Persona | Onde trabalha | Frequência | Conectividade | Dispositivo | Plataforma natural |
|---|---|---|---|---|---|
| **P1 Ricardo** — dono/gestor | Escritório / remoto / entre lojas | Diária (consulta) | Boa (Wi-Fi/4G) | Desktop + celular Android | **Web** (dashboard); celular só para indicadores/alertas |
| **P2 Márcia** — encarregada de turno | Campo (salão/loja) | Múltiplas vezes/turno | **Instável** (Wi-Fi da loja cai) | Celular Android próprio | **PWA Android** (execução + acompanhamento local) |
| **P3 Jean** — operador | Campo (cozinha/chão) | 2–5 execuções/turno | Instável | **Tablet Android compartilhado (quiosque, PIN)** | **PWA Android standalone/quiosque** (RN-A07) |

No ICP brasileiro (food service, oficinas, varejo de bairro), o parque de celular de chão e tablet de loja é **predominantemente Android** — "Web + Android" é o alvo certo, não uma limitação. iOS entra depois, se um segmento premium (hotelaria/clínica de alto padrão) pedir.

**Insight decisivo:** há só dois contextos de uso e eles pedem coisas opostas — o gestor pede densidade e tela grande (web); o operador pede robustez offline e alvos grandes em tela pequena (mobile). A pergunta "web ou mobile?" é mal-posta: o produto é *ambos por persona*. A pergunta real é **"mobile = PWA ou nativo?"**.

## 2. Avaliação fator a fator da necessidade de app nativo

| Fator | PWA cobre? | Observação |
|---|---|---|
| Mobilidade / uso em campo | ✅ Sim | Instalável na tela inicial; abre como app. |
| Câmera (RN-E09) | ✅ Sim | `getUserMedia` + `<input capture>`; compressão em canvas (doc 05 §4). |
| Upload de fotos | ✅ Sim | Blob no IndexedDB + presigned URL com retry (doc 05 §6, cenário 5). |
| Assinatura digital (RN-E04) | ✅ Sim | Canvas — nada nativo. |
| Rapidez / facilidade | ✅ Sim | Depende de UX (doc 07), não de nativo. |
| Offline (NFR-01) | ✅ **Sim, sem ressalva no Android** | Chrome/Android tem Background Sync API — sync em segundo plano com o app fechado. |
| Push (RN-H01) | ✅ **Sim, pleno no Android** | Web Push sem exigir instalação e sem as restrições do Safari. |
| GPS | ➖ Fora do escopo (doc 01 §6) | `geolocation` funciona em PWA se um dia entrar. Não justifica nativo. |
| QR / código de barras | ➖ Fora do escopo | `BarcodeDetector` é nativo do Chrome/Android. Não justifica nativo. |

**Conclusão:** com iOS fora de escopo, **nenhum fator exige app nativo**. No Android, o PWA é funcionalmente equivalente a nativo para este produto.

## 3. Por que o Android resolve o que o iOS complicava

O antigo maior risco (offline em Safari) **deixa de existir** ao cortar iOS. No Chrome/Android:

1. **Background Sync API disponível** → a fila de mutações (doc 05 §6) sincroniza sozinha ao reconectar. O fallback de foreground vira rede de segurança, não caminho principal.
2. **Sem eviction agressivo de IndexedDB** → a fila offline persiste entre turnos e dias, inclusive no tablet-quiosque.
3. **Web Push pleno** → alertas de operador e gestor sem exigir instalação prévia.

O que **ainda** entra como critério de aceite do spike do Sprint 0 (enxuto):
- **Quota de armazenamento** para fila offline + fotos em Blob no device mais fraco do parque (Android Go / 2–3 GB RAM) — testar um turno cheio com fotos antes do upload.
- **Comportamento em WebView** (caso empacote TWA no futuro) — Background Sync e câmera funcionando dentro do wrapper.
- **"Adicionar à tela inicial"** no onboarding (doc 09 §4): no Android melhora retenção, embora não seja pré-requisito de push/offline.

## 4. Controle gerencial — o gestor precisa de app? **Não.**

O gestor (P1) acompanha checklists, vê execução das equipes, verifica fotos, indicadores, aprova/reprova, histórico, pendências, relatórios, alertas, produtividade — **tarefas densas, comparativas e de tela grande** (o "quadro de parede", doc 07 §4). Um app de gestor seria uma versão pior do dashboard num retângulo menor.

- **Web é superior** para todo o trabalho analítico do gestor.
- **Onde mobile agrega ao gestor:** apenas *glanceability* (receber alerta "loja X não abriu" e olhar rápido) — isso é **push web + telas responsivas**, não app dedicado.
- **Exclusivo do dashboard web (nunca portar):** montagem/edição de templates (S02.x), agendamento (S03.x), gestão de equipe/permissões, billing (S08.x), relatórios PDF, dashboard consolidado multi-unidade (S06.1). Doc 05 §6 já os define como *nunca offline*.

## 5. Benchmark de mercado (e por que copiá-lo seria erro)

| Concorrente | Web | Mobile | Distribuição |
|---|---|---|---|
| SafetyCulture (iAuditor) | Admin/analytics | Apps nativos iOS+Android | Nativo pesado; empresa capitalizada; distribui pela loja |
| Jolt | Dashboard | App de tablet (quiosque) + mobile | Nativo para o tablet de loja |
| Xenia / MeazureUp | Dashboard | Apps mobile | Nativo para execução |

O mercado tende a **nativo para execução + web para gestão**. Copiar seria erro de contexto por três razões: (1) esses players têm **time e capital** e escolheram nativo quando o PWA era imaturo (2016–2019) — hoje o Chrome/Android fechou quase toda a lacuna; (2) suportam **iOS**, onde o PWA de fato sofre — **nós não suportamos iOS no MVP**, herdando a parte fácil da plataforma; (3) distribuem por **app store como canal de aquisição**, que **não é o nosso** (funil SEO → ferramenta grátis → web, doc 09). Seguimos o padrão unânime "web para gestor" e divergimos conscientemente de "nativo para execução".

## 6. Arquitetura recomendada (4 opções)

| Opção | Vantagem | Desvantagem | Veredito |
|---|---|---|---|
| Só Web responsivo | Mais barato | **Falha no NFR-01 (offline)** — mata o diferencial | ❌ Descartado |
| **Web + PWA (Android)** | 1 código, offline/push plenos, instalável, custo mínimo, cobre P1/P2/P3 | Sem presença na Play Store (irrelevante — canal é SEO) | ✅ **MVP e escala inicial** |
| Web + App nativo Android | Offline/push/câmera de 1ª classe | +codebase/wrapper, review de loja, custo extra para solo | ⚠️ Só sob gatilho (§8) — ganho marginal sobre PWA |
| Web + Nativo + PWA | Cobertura máxima (inclui iOS) | Complexidade máxima; iOS está fora de escopo | ❌ Overkill e fora do escopo |

Caminho para "app na Play Store" preservado e barato via **TWA (Trusted Web Activity)** — empacota a própria PWA sem reescrever — ou **Capacitor** se surgir necessidade de API nativa específica. Reuso ~100%/~95% do código. Fase 2, *se* acionado.

## 7. Custos e complexidade (Web+PWA vs adicionar nativo)

- **Desenvolvimento:** PWA = 1 codebase (stack do doc 05). Nativo agora = +50–100% de frontend + curva de submissão. Para ~15–20h/semana de fundador solo, nativo no MVP **atrasa o lançamento em meses** sem receita incremental provável.
- **Manutenção:** cada plataforma nativa = ciclo de release, testes de device, políticas de loja mutáveis. PWA faz deploy web contínuo.
- **Infra:** idêntica (mesma API). Sem impacto no NFR-10.
- **Time-to-market:** PWA mantém o cronograma de 11 sprints (doc 08); nativo o estoura.
- **UX:** PWA bem-feito (doc 07) é indistinguível de nativo para este uso no Android.
- **ROI:** o custo marginal do nativo, com iOS fora, compra pouco sobre o PWA Android. Investi-lo antes de clientes pagantes é negativo em valor esperado.

## 8. Roadmap de plataforma (com gatilho medível)

- **Fase 1 (MVP, Sprints 0–11):** Web responsivo + PWA offline-first, alvo **Android**. Spike do Sprint 0 valida os critérios do §3. *Sem nativo, sem iOS.*
- **Gatilho para reavaliar empacotamento/nativo (medir nos 3 meses pós-lançamento):** acionar **somente se** ≥1 for verdadeiro: (a) taxa de falha de sync no Android > 2% das execuções (NFR-12); (b) quota/storage insuficiente em devices reais; (c) Play Store pedida pelos clientes como canal; (d) demanda concreta e paga por iOS.
- **Fase 2 (condicional):** **TWA na Play Store** (empacota a PWA sem reescrita); **Capacitor** só se precisar de API nativa. *Suporte a iOS entra aqui, como projeto próprio, se e quando a demanda (d) justificar.*
- **Fase 3 (diferencial, condicional):** QR na parede abrindo o checklist da unidade, geofencing de execução, integração com impressora térmica de recibo/carimbo (doc 07 §3), biometria para assinatura. A maioria já é viável em PWA Android; entra pela regra "3 clientes pagantes pedindo" (doc 08 §5).

## 9. Recomendação final

- **Estratégia:** Web + PWA offline-first, alvo mobile **Android** (iOS fora de escopo). **Confirma o ADR-1** com margem ainda maior.
- **Por quê:** cobre as 3 personas nos 2 contextos reais; no Android o PWA equivale a nativo (offline/push/câmera plenos); nenhum requisito exige nativo; preserva cronograma e custo de fundador solo; mantém a porta da Play Store aberta quase de graça (TWA).
- **Riscos:** o antigo risco maior (offline em iOS) **foi eliminado por escopo**. Resta risco residual de quota de storage em Android fraco — item de aceite do Sprint 0. Trade-off assumido: usuários iOS ficam sem acesso mobile no MVP (aceitável no parque Android-dominante do ICP; mitigável com acesso web responsivo básico no iOS se necessário).
- **Benefícios:** 1 codebase, time-to-market preservado, custo mínimo, spike de Sprint 0 mais enxuto, UX equivalente a nativo no Android, decisão reversível.
- **Faz sentido para MVP?** Sim — entrega o offline (diferencial central) sem estourar prazo/custo, e o corte de iOS reduz risco e esforço.
- **Continua válida com milhares de usuários?** Sim. Escala é problema de backend (doc 05 §8), não de plataforma cliente. iOS e Play Store, se vierem, são projetos incrementais de baixo custo — sem rearquitetura.
