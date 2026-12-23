@AGENTS.md

# QA Maker — contexto do projeto

Ferramenta interna da Agência FG para auditorias de QA em lojas de e-commerce.
Workspace único compartilhado (sem papéis em v1). Idioma: PT-BR. Desktop, 1440px.

## Stack
Next.js 16 (App Router) · React 19 · Drizzle ORM + Neon (driver HTTP serverless)
· Auth.js v5 (Google OAuth) · Vercel Blob · vitest. Deploy na Vercel.

## Decisões não-óbvias (não quebrar)
- **Next 16: middleware virou `proxy.ts`** na raiz (export `proxy`/default). Não
  crie `middleware.ts`. `params` de páginas é **assíncrono** (`Promise`).
- **Mutações = Server Actions**; leitura = Server Components. Único route handler
  de dados é o upload (`app/api/upload`). Não criar API REST paralela.
- **Auth com config dividida**: `auth.config.ts` é edge-safe (sem DB, usado pelo
  `proxy.ts`); `auth.ts` é Node e faz upsert do usuário via `events.signIn`.
- **Restrição de domínio `@agenciafg.com.br`** é checada em 3 camadas: callback
  `signIn`, `proxy.ts` (401 p/ API, redirect p/ páginas) e `requireFGUser()` em
  toda action/route handler. Fonte única: `lib/auth-domain.ts`. Não usar claim `hd`.
- **`lib/db/index.ts` é lazy** (proxy memoizado) → `next build` não exige env.
- **Progresso**: status `feito` e `nao_possivel` contam; `pendente`/`iniciado`
  não. Lógica em `lib/constants.ts` (`calcProgress`, `deriveProjectStatus`).
- **Projetos nascem com o checklist padrão da FG**: a fonte única é a tabela
  `checklist_template_items`, editada na aba **Checklist FG** (`/checklist`,
  FG-only; validação/reordenação em `lib/checklist-template.ts`). Foi semeada
  pela migração 0009 — não existe mais lista em código. `createProject` lê o
  template e insere projeto + pontos num único `db.batch()` (neon-http **não**
  tem `db.transaction()`), com o id gerado via `crypto.randomUUID()`; template
  vazio → projeto sem pontos. A inserção é uma **cópia**: editar o
  template não altera projetos já criados. Pontos extras seguem sendo criados
  manualmente (`AddPointButton`), escolhendo a "página de QA" (categoria em
  `CATEGORIES`). O board agrupa por categoria na ordem canônica de `CATEGORIES`.
- **Coluna "Checklist FG" do Kanban**: o board **não** é 1:1 com o status. Os
  pontos do checklist padrão são marcados com `project_points.is_default`
  (gravado só pelo `createProject`; ponto criado à mão nasce `false`) e ficam
  retidos numa coluna própria enquanto não forem resolvidos — só `feito`/
  `nao_possivel`/`nao_se_aplica` (`CLOSED_STATUSES`) os movem para a coluna
  do status; `iniciado` e `aguardando_validacao` mudam apenas o pill. Ponto avulso nunca
  entra nessa coluna; soltar um ponto do checklist de volta nela reabre como
  `pendente`. Fonte única: `boardColumnOf`/`statusForDrop` em
  `lib/constants.ts`. O dropdown (`statusMenuOptions`) oferece, na ordem do
  fluxo, Iniciado/Aguardando validação/Feito/Não possível e, fora de
  `pendente`, "Voltar para pendente"; a coluna resultante sai de
  `boardColumnOf`. Pelo dropdown um ponto do checklist pode ir a `iniciado`
  ou `aguardando_validacao` (só o pill muda) — o arraste não permite.
- **Fluxo de validação (obrigatório para ponto avulso)**: Pendente →
  Iniciado (dev) → Aguardando validação → Feito (atendimento valida).
  `canSetStatus(point, to)` em `lib/constants.ts` é a fonte única e recebe o
  ponto (`{ status, isDefault }`): ponto avulso só vai para Feito a partir
  de `aguardando_validacao`; **item do Checklist FG (`is_default`) vai
  direto para Feito** (é verificação do auditor, não correção de dev).
  Aplicado no arraste (`statusForDrop`), no dropdown (`statusMenuOptions` /
  `StatusDropdown` com `isDefault`; opção desabilitada) e no servidor
  (`changePointStatus` usa o `is_default` do banco; devolve `{ error }`).
  Voltar etapas e "Não possível" são livres. `aguardando_validacao` **não**
  conta no progresso (não está em `DONE_STATUSES`). O valor foi adicionado ao
  enum `point_status` pela migração 0010 (só `ADD VALUE`, no fim do enum).
- **"Não se aplica"** (`nao_se_aplica`, migração 0012): item que não vale
  para a loja. Três conjuntos em `lib/constants.ts`, não confundir:
  `DONE_STATUSES` (feito, não possível) = numerador do progresso;
  `EXCLUDED_STATUSES` (não se aplica) = sai do total; `CLOSED_STATUSES`
  (os três) = tira o ponto da coluna Checklist FG. `calcProgress` e o SQL de
  `listProjectsWithProgress`/`getProjectProgress` usam as mesmas constantes.
  Livre a partir de qualquer status; não manda Slack, exceto se fechar o
  último ponto aberto (aí vai "projeto concluído"). Não entra em
  `isOutOfScope`. Última coluna do board, recolhida por padrão.
- **Reabertura**: entregue (`aguardando_validacao`/`feito`) → `iniciado`/
  `pendente` é reabertura (`isReopening`) por QUALQUER caminho (botão
  "Reabrir" com motivo, dropdown ou arraste) — tudo passa por
  `changePointStatus` em `app/projetos/[id]/actions.ts`: incrementa
  `reopen_count` no mesmo UPDATE, grava evento `reopened` e avisa
  `reopenRecipient` (responsável pela correção, senão o Dev). O motivo vira
  comentário "Reaberto: …".
- **Histórico** (`point_events`, `lib/point-events.ts`): `updateProjectPoint`
  aceita `history` e grava alteração + evento no mesmo `db.batch`. Toda
  action que muda um ponto registra (status, reopened, edited, media, figma,
  triage, assignee) e pula no-ops. `getPointActivityAction` devolve
  comentários + eventos; para o externo, `visibleEvents` remove os tipos
  FG-only (figma, assignee) — nunca exponha esses eventos por outro caminho.
- **"Como verificar"** (`criterio`, migração 0014): em
  `checklist_template_items` (editável em /checklist) e, copiado pelo
  `createProject`, em `project_points`; aparece no detalhe do ponto abaixo da
  descrição, para qualquer ator que veja o ponto. O template tem também
  `check_key` (única, para a automação): semeada pela migração, **não** editável
  na tela e independente do título — item criado na aba nasce sem chave.
- **Checklist por plataforma/tipo**: `checklist_template_items.platforms` e
  `project_types` (listas; vazia = vale para todos) e `projects.project_type`
  (`PROJECT_TYPES`). `createProject` copia só `templateItemApplies` —
  projeto sem plataforma/tipo informado não filtra aquela dimensão. O modal
  "Novo projeto" mostra a prévia de quantos itens serão copiados.
- **Responsáveis: Dev + Atendimento** (`lib/project-roles.ts`). `projects`
  tem `devEmail` — mapeado na coluna legada `responsible_email` (o antigo
  "Responsável" único virou o Dev; sem rename de propósito) — e
  `atendimentoEmail` (`atendimento_email`, migração 0010). Dois
  `ProjectRoleSelect` no cabeçalho do projeto, `setProjectRoleAction`
  (FG-only). O Slack (`notifyProjectTeam`) avisa os dois — sem repetir a
  mesma pessoa e sem avisar quem fez a ação (`notificationRecipients`) — em:
  ponto novo, entrada em Aguardando validação, Feito/Não possível e projeto
  concluído.
- **Layout do Kanban** (`PointsBoard.module.css` + `board-layout.ts`),
  colunas com rolagem própria: página do projeto **fluida** (100% da largura) e board com
  **altura fixa** (`calc(100dvh - 1.5rem)`, mínimo 28rem) e `overflow-x`
  próprio — a barra horizontal fica no rodapé do board, sempre visível. Cada
  coluna rola os próprios cards (`.columnBody` com `overflow-y`) e o
  cabeçalho fica no topo dela. Mínimo legível por coluna (14rem; vazia
  compacta; "Não se aplica" recolhida com 9rem) — se não couber, o board
  rola, o card nunca é espremido. O título da coluna nunca quebra nem é
  cortado: `.columnLabel` é `nowrap`, toda trilha começa em `min-content`
  (o cabeçalho manda) e o piso de cada coluna vem de `columnMinWidth`
  (inline); `.columnBody` tem `contain: inline-size` para os cards não
  alargarem a coluna.
- **Campos do projeto** (`lib/project-fields.ts`, migração 0011, FG-only):
  plataforma (texto validado em `PLATFORMS`, não enum — incluir nova não
  precisa de migração), `store_url` e "Link da tarefa" (`taskUrl` no código,
  coluna legada `runrun_url` — renomeado só no código, sem migração), além
  de Figma/Admin. Sem plataforma ou URL da loja (`missingProjectInfo`), o topo
  do projeto mostra a faixa `IncompleteInfoBanner`; ela e o cabeçalho abrem o
  mesmo `ProjectInfoDialog`.
  Todas as URLs passam por `normalizeProjectUrl`. Criação (`createProject`,
  com Dev/Atendimento) e edição (`setProjectInfoAction`) usam
  `parseProjectInfo`; o formulário é `ProjectInfoFields`.
- **Triagem do ponto** (`lib/point-fields.ts`, migração 0011): prioridade e
  dispositivo (texto validado; o externo vê e define nos próprios pontos —
  `updatePointFieldsAction`, mesma posse de status) e responsável pela
  correção `assignee_email` (FG-only: `setPointAssigneeAction` com
  `requireFGUser`, `getProjectPoints` zera para o externo, `addPoint` só lê
  de FG). Atribuir avisa a pessoa no Slack (`notifyUser` +
  `pointAssignedMessage`, link com `?ponto=`). `/api/ext/cards` aceita os
  três como opcionais e **tolerantes** (`lenientPointFields`: ausente ou
  inválido → null, nunca erro). Pessoas são validadas por
  `parseAssignableUser` (`lib/assignable-user.ts`).
- **Filtros**: projeto (`lib/point-filters.ts`) — página, status,
  responsável (FG), prioridade, dispositivo e "Fora do Figma" (FG), na URL
  via `replaceUrlParams`; responsável e escopo são descartados para o
  externo. "Fora do escopo" = `isOutOfScope` (avulso e `!in_figma`), a mesma
  regra no contador do topo e no filtro. Lista `/projetos`
  (`lib/project-filters.ts`) — busca por nome, Pessoa (Dev OU Atendimento,
  ou "sem responsável") e plataforma, aplicados no servidor via
  searchParams.
- **Selects**: cada `<select>` estiliza a própria caixa no CSS Module com
  `appearance: var(--select-appearance)`; `app/globals.css` liga o select
  customizável (`base-select`) onde o navegador suporta, estilizando a lista
  aberta no padrão FG, e força a cor das `<option>` (não herdam a cor do
  status). Novo select: use o token, não `appearance: none`.
- **Print do ponto**: estado e upload ficam no `PointsBoard` (ação otimista
  `image`), para card e modal mostrarem a mesma mídia. Anexar: botão 📎 no
  card, soltar arquivo em qualquer parte do card, ou Ctrl+V no detalhe e no
  "Novo ponto" (`firstClipboardImage`). Todos passam por `validateImageFile`
  e `uploadImageFile` (`/api/upload`) e gravam com `setPointImage`.
- **De/para com o Figma e links do projeto são FG-only**:
  `project_points.in_figma` (checkbox "Previsto no Figma inicial" no card,
  lista, modal e "Novo ponto") e `projects.figma_url`/`admin_url`. As actions
  `setPointInFigma` e `setProjectLinksAction` usam `requireFGUser` (nunca
  `requireProjectActor`); `getProjectPoints` zera `inFigma` para o externo e o
  `addPoint` só lê o checkbox de FG. Links passam por `normalizeProjectUrl`
  (`lib/project-links.ts`): só http(s) e **sem credenciais** — o admin guarda
  apenas o link, nunca usuário/senha.
- **Edição de ponto** (página/título/descrição, botão "Editar" no card, lista
  e modal): `updatePointDetailsAction` com `requireProjectActor` +
  `assertCanMutate` — mesma posse de status/excluir. Validação em
  `lib/point-details.ts` (aceita manter página legada fora de `CATEGORIES`).
  Não toca `is_default`: ponto do checklist editado segue na coluna Checklist
  FG, e o template não muda.
- **`display_order` de novos pontos** vem de `getMaxDisplayOrder(projectId)`
  (sem filtro por ator) — derivar da lista visível colidiria com o checklist
  padrão, já que o ator externo só enxerga os pontos externos.
- **Acesso externo (convidado do cliente)**: pessoas fora do domínio FG acessam
  UM projeto via link tokenizado (`/acesso/[token]`, Node runtime → grava
  cookie assinado `qam_ext_share_{projectId}`), sem login. Fonte da sessão
  externa: `lib/external-share-token.ts` (HMAC **Web Crypto**, nunca
  `node:crypto`/`Buffer` — é importado pelo `proxy.ts`/Edge; env
  `EXTERNAL_SHARE_COOKIE_SECRET`). Autorização por ator:
  `requireProjectActor(projectId)` em `lib/auth-guard.ts` (FG OU externo;
  revogação sempre reconferida no banco). Regras: externo vê só pontos com
  `created_by_is_external = true`, mas edita/exclui só os próprios
  (`created_by = share.id`); tag "Qa Cliente" só aparece para FG. **Nunca**
  troque `deleteProjectAction`, `setPointInFigma`, `setProjectLinksAction`, as
  `share-actions` nem as actions de `/checklist` por `requireProjectActor` —
  são FG-only (`requireFGUser`). `project_points.created_by`/`updated_by` são
  polimórficos (e-mail FG ou `project_shares.id`), sem FK.
- **`error_image_url` pode ser vídeo**: a extensão envia gravações (GIF, WebM,
  MP4) direto ao Blob com token de cliente emitido por `/api/ext/uploads`
  (regras em `lib/media.ts`; o arquivo não passa pela função, que tem teto de
  4,5 MB na Vercel), e `/api/ext/cards` recebe só a `mediaUrl`, conferida com
  `head()`. Sem coluna nova: quem exibe o "print" decide `<img>` vs `<video>`
  por `isVideoUrl` (`ImageSlot`, `ImageZoomModal`, `PointDetailModal`). GIF
  anima no `<img>`. O upload do dashboard (`lib/image.ts`) continua só imagem.
- **Datas sempre via `lib/format-date.ts`** (fuso fixo `America/Sao_Paulo`,
  strings montadas das partes numéricas). Nunca `Intl.DateTimeFormat`/
  `toLocale*` sem `timeZone` em componente: o servidor (Vercel) roda em UTC e
  o navegador em BRT → erro de hidratação #418. Tempo relativo é a função
  pura `formatRelativeTime(d, now)`; no componente o `now` vem de `useNow()`
  (`lib/use-now.ts`, `null` no SSR/hidratação → mostra data absoluta).
  Nunca `Date.now()` no render.
- **Trilha "Atualizado por"**: criar ponto **não** grava `updated_by` (fica
  nulo até a 1ª alteração). `getProjectPoints` devolve `wasUpdated` (pontos
  legados do checklist com `updated_at` = `projects.created_at` contam como
  não alterados) e nomes resolvidos (`users.name` / `share.displayName`);
  a exibição sai de `pointAuditLine` (`lib/point-audit.ts`): alterado →
  "Atualizado por", avulso intocado → "Criado por", checklist intocado → nada.
- **Estado do board na URL**: `?view=lista` (+ localStorage) e `?ponto=<id>`
  (abre o modal; ignorado se o ponto não está na lista do ator). Atualização
  via `window.history.replaceState` (`components/points/url-state.ts`), não
  `router.replace` — este refaria o render do servidor (consultas) a cada
  abrir/fechar de modal.
- **Card/linha de ponto**: o controle que abre o detalhe é o botão do título;
  o clique no corpo é só atalho de mouse (`shouldOpenFromClick` ignora
  controles internos). Não volte a pôr `role="button"`/`tabIndex` no
  `<article>` (interativos aninhados).
- **Excluir projeto** fica no menu "⋯" (`ProjectMenu`) e exige digitar o nome;
  `deleteProjectAction(projectId, typedName)` reconfere no servidor
  (`confirmsProjectName`).
- **Seletores de Dev/Atendimento** escondem contas que não são pessoas
  (`HIDDEN_USER_EMAILS` em `lib/hidden-users.ts`, ex.: "Smoke Test" do setup
  inicial) — elas continuam no banco.
- **Relatório de QA** (`/projetos/[id]/relatorio`, FG-only, item no menu
  "⋯"): Server Component só leitura. A página confere `getFGUser()` por conta
  própria — o `proxy.ts` deixa quem tem cookie de convidado entrar em
  qualquer `/projetos/<id>/…`. Montagem pura em `lib/report.ts`
  (`buildReport`: ordem/numeração iguais às do board, totais por status e
  página, `hideChecklist` e `separateOutOfScope` via `?ocultarChecklist=1`/
  `?escopo=1`, "Fora do escopo" = `isOutOfScope`); dados em
  `lib/report-data.ts` (`loadReport`). Impressão: `@media print` em
  `app/globals.css` some com tudo que tem `data-print-hide` (header, barra de
  ferramentas).
- **Link público do relatório** (`/r/[token]`, sem login, `noindex`): tabela
  própria `project_report_links` (migração 0013), **não** `project_shares` —
  assim um token de relatório nunca vale como acesso ao projeto em
  `/acesso/[token]`. Guarda só o hash (`sha256Hex`); as opções ficam fixas no
  link (`options` jsonb, lidas por `parseStoredReportOptions`). Gerar/revogar:
  `report-actions.ts` (`requireFGUser`). A versão `audience: "public"` tira
  responsável pela correção, Figma por ponto, "Qa Cliente", reaberturas
  (`reopenCount` zerado) e histórico. O selo "Reaberto N×" só aparece na
  tela do relatório da FG e tem `data-print-hide` (fora do PDF). A contagem
  "N itens não se aplicam" sai de `excludedCountLabel` (board e relatório).
  Rotas sem login: fonte única `lib/public-paths.ts` (`isPublicPath`, usada
  pelo `proxy.ts`).
- **`projects.completed_at`** (migração 0013): `syncProjectCompletion` grava
  quando o projeto chega a 100% e limpa se reabrir; chamado após mudar
  status, criar ou excluir ponto (inclui `/api/ext/cards`). Projetos que já
  estavam em 100% antes da 0013 ficam nulos — o painel aproxima pela última
  atualização de ponto e mostra "aprox.".
- **Painel** (`/painel`, FG-only, aba no `MainNav`): `getDashboardData` em
  `lib/db/queries.ts` (poucas consultas agregadas) + regras puras em
  `lib/dashboard.ts` — "aberto" = fora de `CLOSED_STATUSES`; "parado" = não
  concluído e sem atividade (ponto, comentário ou histórico) há 7/14/30 dias
  (`?dias=`); tempo médio até 100% via `averageCompletion`; "por responsável"
  usa o responsável efetivo (`effectiveAssignee` em `lib/project-roles.ts`, a
  mesma regra do aviso de reabertura): responsável pela correção, senão o Dev.

## Comandos
- `npm run dev` · `npm run build` · `npm test` (vitest)
- `npm run db:generate` (migração a partir do schema) · `db:migrate` · `db:studio`

## Env (.env.local — ver .env.example)
`DATABASE_URL` (Neon, pooled; local = branch de dev, ver README) · `AUTH_SECRET` · `AUTH_GOOGLE_ID` ·
`AUTH_GOOGLE_SECRET` · `BLOB_READ_WRITE_TOKEN`. No Google OAuth, redirect URI =
`<origin>/api/auth/callback/google`.

## Pendências do plano
Domínio de deploy e plano Vercel — ver perguntas abertas do plano de
implementação.
