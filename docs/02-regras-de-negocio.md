# 02 — Regras de Negócio

Fonte da verdade funcional. Toda user story (doc 03) referencia regras daqui por ID. Convenção: `RN-<domínio><nº>`. Alterações neste doc exigem revisão dos docs 03, 04 e 06.

---

## A. Contas, tenancy e usuários

- **RN-A01** — Toda conta pertence a exatamente uma **Organização** (tenant). Todo dado do sistema é escopado por organização; não existe recurso compartilhado entre organizações.
- **RN-A02** — Papéis por organização: **Admin** (tudo, incl. billing), **Gestor** (gerencia unidades atribuídas: templates, agendamentos, NCs, relatórios, usuários operadores), **Operador** (executa checklists e trata NCs atribuídas a ele; não vê dashboard nem configurações).
- **RN-A03** — O criador da organização é Admin e não pode ser removido enquanto for o único Admin.
- **RN-A04** — Gestores e Operadores são vinculados a uma ou mais **unidades**; só enxergam dados das unidades a que pertencem. Admin enxerga todas.
- **RN-A05** — Convite de usuário por e-mail expira em 7 dias e pode ser reenviado. E-mail é único por organização (o mesmo e-mail pode existir em organizações diferentes).
- **RN-A06** — **Operador sem e-mail:** Admin/Gestor pode criar operador com nome + PIN numérico de 4–6 dígitos, válido apenas no **modo quiosque** (RN-A07). PIN é único por unidade.
- **RN-A07** — **Modo quiosque:** um dispositivo autenticado por um Gestor/Admin pode ser colocado em modo quiosque vinculado a uma unidade. Nele, operadores entram por PIN e a sessão do operador expira ao concluir/abandonar o checklist ou após 15 min de inatividade. O vínculo do dispositivo expira em 30 dias ou por revogação remota.
- **RN-A08** — Desativar usuário: bloqueia login imediatamente, preserva todo o histórico (execuções continuam atribuídas a ele). Usuário nunca é apagado fisicamente enquanto tiver histórico (ver RN-J04 para LGPD).

## B. Unidades e setores

- **RN-B01** — **Unidade** = local físico de operação (loja, hotel, planta). É a dimensão de cobrança (RN-I01) e de análise.
- **RN-B02** — Unidade contém **setores** opcionais (Cozinha, Salão, Recepção…) usados para organizar checklists e filtrar dashboards. Sem setor, tudo cai no setor implícito "Geral".
- **RN-B03** — Cada unidade tem fuso horário próprio. **Toda regra de janela/prazo/recorrência é avaliada no fuso da unidade**, nunca no do usuário ou do servidor.
- **RN-B04** — Desativar unidade: interrompe geração de novas execuções, preserva histórico, deixa de contar para cobrança no ciclo seguinte.

## C. Templates de checklist

- **RN-C01** — Template pertence à organização e é publicado em uma ou mais unidades. Contém: nome, setor, descrição, e lista ordenada de itens.
- **RN-C02** — Tipos de item: `sim_nao`, `multipla_escolha` (opções definidas, com marcação de quais reprovam), `numero` (com faixa aceitável mín/máx e unidade de medida), `texto` (livre), `foto` (captura obrigatória). Qualquer item pode adicionalmente exigir foto e/ou observação como evidência complementar.
- **RN-C03** — Item pode ser marcado como **crítico**. Item crítico reprovado dispara NC automática (RN-G01).
- **RN-C04** — Reprovação por tipo: `sim_nao` = resposta "não" (ou "sim", configurável por item); `multipla_escolha` = opção marcada como reprovada; `numero` = valor fora da faixa. `texto` e `foto` não reprovam por si.
- **RN-C05** — **Versionamento:** editar template publicado gera nova versão. Execuções em andamento ou concluídas permanecem vinculadas à versão com que foram geradas — histórico nunca muda retroativamente.
- **RN-C06** — Template com execuções históricas não pode ser excluído, apenas arquivado (para de gerar execuções; histórico preservado).
- **RN-C07** — Itens podem ser marcados **N/A** durante a execução somente se o template permitir N/A para aquele item; N/A exige observação e não conta como reprovação nem como aprovação no cálculo de conformidade (RN-E10).

## D. Agendamento e geração de execuções

- **RN-D01** — **Agendamento** vincula: template + unidade + recorrência + janela de execução + responsáveis (setor, papel, usuários específicos, ou "qualquer operador da unidade").
- **RN-D02** — Recorrências suportadas: diária (com N ocorrências/dia — ex.: por turno, cada uma com janela própria), dias específicos da semana, mensal (dia do mês). Feriados/exceções: datas de pausa configuráveis por agendamento.
- **RN-D03** — Janela de execução = hora de abertura e hora limite (ex.: abertura 06:00–09:00). A janela pode cruzar meia-noite (turno noturno).
- **RN-D04** — O sistema **materializa execuções** (instâncias) com 48h de antecedência via job recorrente. Cada instância nasce `agendada` e vira `disponivel` na abertura da janela.
- **RN-D05** — Estados da execução: `agendada → disponivel → em_andamento → concluida` | `concluida_com_atraso` | `perdida`. Após o fim da janela: `disponivel/em_andamento` viram `atrasada` (ainda executável); passado o **prazo de tolerância** (configurável por agendamento, padrão 4h, máx. até a próxima ocorrência), vira `perdida` e não pode mais ser executada.
- **RN-D06** — Execução `perdida` é registro permanente e conta negativamente na taxa de conformidade (RN-E10). Não existe "apagar execução perdida".
- **RN-D07** — Execução avulsa (não agendada) pode ser iniciada por Gestor/Admin a partir de qualquer template publicado na unidade; entra no histórico marcada como `avulsa`.

## E. Execução

- **RN-E01** — Qualquer responsável elegível (RN-D01) pode **assumir** uma execução `disponivel`; ao assumir, ela fica `em_andamento` e bloqueada para outros (visível quem assumiu). Gestor pode reatribuir.
- **RN-E02** — Respostas são salvas item a item (auto-save), localmente primeiro (offline-first, RN-E07). Execução pode ser pausada e retomada pelo mesmo usuário.
- **RN-E03** — Concluir exige: todos os itens respondidos (ou N/A permitido, RN-C07) e evidências obrigatórias anexadas. Itens críticos reprovados **não bloqueiam a conclusão** — geram NC (RN-G01); o que bloqueia é item sem resposta.
- **RN-E04** — Conclusão exige **assinatura do executor** (traço no canvas ou confirmação por PIN no modo quiosque), registrada com data/hora.
- **RN-E05** — **Imutabilidade:** execução concluída é somente leitura para sempre. Correções são feitas via **anotação de retificação** (comentário datado e assinado por Gestor/Admin), nunca por edição da resposta original.
- **RN-E06** — Cada resposta registra: autor, hora do dispositivo, hora do servidor (no sync), e origem (`online`/`offline`). A **hora do servidor é a autoritativa** para prazos; a hora do dispositivo é exibida como referência. Execução sincronizada após a janela, mas com respostas capturadas dentro dela (hora do dispositivo), é marcada `concluida` com flag `sync_tardio` — vale para conformidade, mas o flag fica visível para auditoria de fraude.
- **RN-E07** — **Offline:** executar checklist (assumir, responder, fotografar, assinar, concluir) funciona 100% sem rede, com fila local de sincronização. Administração (criar template, agendar, dashboards) exige rede.
- **RN-E08** — Conflito de sync (dois operadores assumiram a mesma execução offline): vence quem **concluiu** primeiro (hora de servidor do sync); a segunda conclusão é preservada como `execucao_duplicada` anexada à principal — nada se perde, Gestor é notificado.
- **RN-E09** — Foto: capturada pela câmera ou galeria (configurável por item — "somente câmera" disponível), comprimida no cliente (máx. 1920px, ~200–400KB), armazenada localmente até o upload. Limite de 10 fotos por item.
- **RN-E10** — **Taxa de conformidade** (por execução) = itens aprovados / (itens aprovados + reprovados). N/A e texto/foto puros ficam fora do denominador. **Conformidade da unidade no período** = média das execuções concluídas, com execuções `perdidas` entrando como 0%. **Pontualidade** = concluídas dentro da janela / total esperado.

## F. Não-conformidades (NC) e ações corretivas

- **RN-G01** — Item crítico reprovado gera NC automaticamente na conclusão da execução. Item não-crítico reprovado gera NC somente se o executor ou o gestor abrir manualmente.
- **RN-G02** — NC contém: item de origem (com evidências), gravidade (herdada do item: crítica/normal), descrição, unidade/setor, status.
- **RN-G03** — Estados da NC: `aberta → em_tratamento → resolvida → verificada` (opcionalmente `cancelada` por Gestor com justificativa obrigatória).
- **RN-G04** — NC crítica exige **responsável e prazo** definidos por um Gestor em até 24h da abertura; NCs críticas sem responsável aparecem destacadas no dashboard e notificam o Gestor diariamente até atribuição.
- **RN-G05** — Resolver NC exige descrição da ação tomada; evidência fotográfica é configurável por organização (padrão: obrigatória para NC crítica).
- **RN-G06** — `verificada` só pode ser marcada por usuário diferente de quem marcou `resolvida` (princípio dos quatro olhos), exceto em organizações com um único usuário ativo.
- **RN-G07** — NC vencida (prazo estourado sem resolução) notifica responsável e Gestor e entra no indicador "NCs vencidas" do dashboard.

## H. Notificações

- **RN-H01** — Canais: push (web push), e-mail e central in-app. Preferências por usuário e por tipo de evento.
- **RN-H02** — Eventos padrão: janela aberta (para responsáveis), execução prestes a expirar (60 min antes do limite), execução perdida (Gestor), NC criada/atribuída/vencida, resumo diário do Gestor (07:00 fuso da unidade: pendências de ontem + agenda de hoje).
- **RN-H03** — Notificações respeitam o fuso da unidade e não são enviadas para usuários desativados. Agrupamento: máx. 1 e-mail de resumo/dia por usuário para eventos não-críticos; NC crítica é imediata e individual.

## I. Planos, limites e billing

- **RN-I01** — Cobrança **por unidade ativa/mês** (RN-B01). Free: 1 unidade. Starter: US$29/unid. Pro: US$49/unid com desconto progressivo (3+ unid: −10%; 6+: −20%). Anual = 10 meses.
- **RN-I02** — Limites do Free: 1 unidade, 3 checklists ativos (templates publicados), 5 usuários, histórico visível de 7 dias, sem export PDF de histórico, sem relatórios agendados. **Dados além de 7 dias não são apagados** — ficam invisíveis e reaparecem integralmente no upgrade (incentivo central de conversão).
- **RN-I03** — Trial: 14 dias de Pro, sem cartão, uma vez por organização. Ao expirar sem assinar, degrada para Free; se exceder limites do Free, a conta entra em **modo leitura** (executa nada, vê tudo) até adequação ou upgrade.
- **RN-I04** — Downgrade: aplica no fim do ciclo pago. Excedentes (unidades/checklists além do limite) são escolhidos pelo Admin; sem escolha até o fim do ciclo, os mais recentes são desativados automaticamente.
- **RN-I05** — Inadimplência: retry do Stripe por 14 dias (dunning) com avisos; após isso, modo leitura por 60 dias; após 60 dias, conta arquivada (dados preservados por mais 12 meses — RN-J02).
- **RN-I06** — Todo enforcement de limite é **server-side**; o cliente apenas exibe estado.

## J. Dados, auditoria e LGPD/GDPR

- **RN-J01** — Trilha de auditoria imutável para: login, criação/edição/arquivamento de template (com diff de versão), alterações de agendamento, reatribuições, retificações (RN-E05), mudanças de papel, mudanças de plano, exports. Retenção: mesma do plano de dados.
- **RN-J02** — Retenção pós-cancelamento: dados preservados por 12 meses (reativação integral), depois anonimizados/expurgados. Admin pode solicitar **export completo** (JSON + PDFs + fotos em ZIP) a qualquer momento, inclusive no Free.
- **RN-J03** — Fotos e assinaturas são dados da organização; o contrato (ToS) define a organização como controladora e o OpsChecklist como operador (LGPD art. 39 / GDPR processor).
- **RN-J04** — Direito de eliminação de ex-funcionário: dados pessoais (nome, e-mail, assinaturas) são **pseudonimizados** ("Operador removido #N") preservando a integridade do histórico operacional — a execução continua existindo, sem identificar o titular.
- **RN-J05** — Dados hospedados em uma única região por organização (padrão: us-east-1; sa-east-1 como opção futura). Sem transferência entre regiões.

## K. Ferramenta gratuita pública (funil)

- **RN-K01** — O **gerador público de checklists** funciona sem login: escolher segmento → escolher/editar modelo → baixar PDF com marca d'água discreta do OpsChecklist.
- **RN-K02** — Salvar o checklist criado, remover marca d'água ou usar mais de 3 downloads/dia (por dispositivo) exige criar conta Free — a conta nasce com aquele checklist já importado como template (continuidade do funil).
- **RN-K03** — Biblioteca pública de modelos (SEO): cada modelo tem página própria indexável com o checklist visível em HTML (não só PDF), por segmento × tarefa. Modelos são mantidos pelo produto, não por usuários (qualidade e consistência de marca).
