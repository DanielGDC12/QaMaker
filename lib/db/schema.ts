import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  index,
  jsonb,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { POINT_STATUSES } from "@/lib/constants";

/** Enum de status do ponto — alinhado a lib/constants.ts (fonte única). */
export const pointStatusEnum = pgEnum("point_status", POINT_STATUSES);

/* ── Usuários (derivados do Google, sem senha) ────────────── */
export const users = pgTable("users", {
  email: text("email").primaryKey(),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  // Cache do ID de usuário no Slack (resolvido via users.lookupByEmail na 1ª
  // notificação). Nullable: preenchido sob demanda. Nunca é PII sensível.
  slackUserId: text("slack_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/* ── Projetos (lojas) ─────────────────────────────────────── */
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.email),
    // Responsáveis pelo projeto (usuários FG), notificados no Slack: o Dev
    // (implementa) e o Atendimento (valida "Aguardando validação" → Feito).
    // Nullable: o projeto pode ficar sem um ou ambos. Só e-mail FG
    // (users.email) — o ator externo nunca é responsável.
    // O Dev usa a coluna legada `responsible_email` (o antigo "Responsável"
    // único virou o Dev) — sem rename para não quebrar o banco em produção.
    devEmail: text("responsible_email").references(() => users.email),
    atendimentoEmail: text("atendimento_email").references(() => users.email),
    // Links de referência do projeto (FG-only — o ator externo nunca os vê).
    // Só URL http(s) normalizada por `normalizeProjectUrl`; credenciais do
    // admin ficam fora do sistema de propósito.
    figmaUrl: text("figma_url"),
    adminUrl: text("admin_url"),
    // Plataforma da loja (valor de PLATFORMS em lib/project-fields.ts —
    // texto validado no app, não enum, para incluir novas sem migração),
    // URL da loja/homologação e link da tarefa (gestor de tarefas qualquer).
    // FG-only, opcionais.
    platform: text("platform"),
    storeUrl: text("store_url"),
    // "Link da tarefa". A coluna mantém o nome legado `runrun_url` (era só
    // Runrun) — renomeada só no código, sem migração.
    taskUrl: text("runrun_url"),
    // Tipo de projeto (PROJECT_TYPES: implantação, replicação de layout,
    // migração). Com a plataforma, filtra os itens do Checklist FG copiados
    // na criação. Opcional.
    projectType: text("project_type"),
    // Quando o projeto chegou a 100% (volta a null se cair abaixo). Mantido
    // por `syncProjectCompletion`; base do "tempo médio até 100%" do painel.
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("idx_projects_created_by").on(t.createdBy)]
);

/* ── Acessos externos (compartilhamento por link tokenizado) ──
   Representa "a FG liberou acesso a UM projeto para a pessoa X". O ator
   externo não passa por Google OAuth — logo, não tem linha em `users`. O
   token bruto NUNCA é persistido (só o hash sha256). Nunca deletamos a
   linha: revogar apenas seta `revokedAt`, para os pontos criados por esse
   ator continuarem resolvíveis (nome de exibição na trilha de auditoria). */
export const projectShares = pgTable(
  "project_shares",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    // Texto livre — referência interna da FG. NUNCA usado para autenticação.
    contactNote: text("contact_note"),
    // sha256(token) em hex. O token bruto só existe no momento da criação.
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.email),
    // null = ativo. Revogação é soft-delete (preserva a autoria dos pontos).
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("idx_project_shares_project").on(t.projectId)]
);

/* ── Links públicos do relatório (somente leitura) ────────────
   Mesmo padrão de `project_shares` (token aleatório, só o hash sha256 no
   banco, revogação por `revokedAt`), mas em TABELA PRÓPRIA de propósito: um
   link de relatório nunca pode ser aceito como acesso ao projeto
   (/acesso/[token] só lê project_shares). `options` fixa o que o link
   mostra (ReportOptions em lib/report.ts), escolhido por quem gera. */
export const projectReportLinks = pgTable(
  "project_report_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    options: jsonb("options").$type<Record<string, unknown>>().notNull().default({}),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.email),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("idx_project_report_links_project").on(t.projectId)]
);

/* ── Pontos por projeto (criados manualmente por auditoria) ── */
export const projectPoints = pgTable(
  "project_points",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    // "Como verificar": copiado do template na criação (só itens do
    // Checklist FG têm; ponto avulso fica nulo).
    criterio: text("criterio"),
    displayOrder: integer("display_order").notNull(),
    status: pointStatusEnum("status").default("pendente").notNull(),
    errorImageUrl: text("error_image_url"),
    notes: text("notes"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    // Campo polimórfico: e-mail FG (users.email) OU project_shares.id.
    // Sem FK — os dois espaços de valores são disjuntos (e-mail vs UUID) e
    // um ator externo pode ser o último editor de um ponto que ele criou.
    createdBy: text("created_by"),
    // Discriminador barato p/ o filtro de visibilidade e a tag "Qa Cliente"
    // (evita JOIN no caminho quente). Todo ponto legado nasce como false.
    createdByIsExternal: boolean("created_by_is_external")
      .default(false)
      .notNull(),
    // Discriminador de origem: true = card criado pela extensão de navegador
    // (tag "Extensão"). Pontos do checklist/UI nascem false.
    createdViaExtension: boolean("created_via_extension")
      .default(false)
      .notNull(),
    // true = ponto copiado do checklist_template_items na criação do projeto.
    // Governa a coluna "Checklist FG" do Kanban e a restrição de movimento
    // (ver `boardColumnOf`/`statusForDrop` em lib/constants.ts). Pontos
    // criados à mão (UI, extensão, ator externo) nascem false.
    isDefault: boolean("is_default").default(false).notNull(),
    // De/para com o layout: true = o item já estava previsto no Figma inicial
    // (bug de implementação); false = fora do Figma (pedido novo). Marcação
    // interna da FG — o ator externo não vê nem altera.
    inFigma: boolean("in_figma").default(false).notNull(),
    // Somente exibição ("Atualizado por X"). Sem FK — pode ser um share.id.
    updatedBy: text("updated_by"),
    // Triagem (lib/point-fields.ts), todos opcionais. Responsável pela
    // correção é usuário FG e FG-only (o externo nunca vê); prioridade e
    // dispositivo são texto validado no app (vistos pelo externo).
    assigneeEmail: text("assignee_email").references(() => users.email),
    priority: text("priority"),
    device: text("device"),
    // Quantas vezes o ponto foi reaberto (entregue → reprovado; ver
    // `isReopening`). Marca "Reaberto" e contador no card.
    reopenCount: integer("reopen_count").default(0).notNull(),
  },
  (t) => [
    index("idx_project_points_project").on(t.projectId),
    index("idx_project_points_status").on(t.projectId, t.status),
  ]
);

/* ── Comentários por ponto (thread de discussão / justificativas) ──
   Autor polimórfico como em project_points.created_by: e-mail FG (users.email)
   OU project_shares.id (ator externo). Sem FK — os dois espaços de valores são
   disjuntos (e-mail vs UUID). Cascade: some junto com o ponto. */
export const pointComments = pgTable(
  "point_comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pointId: uuid("point_id")
      .notNull()
      .references(() => projectPoints.id, { onDelete: "cascade" }),
    authorId: text("author_id").notNull(),
    authorIsExternal: boolean("author_is_external").default(false).notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("idx_point_comments_point").on(t.pointId)]
);

/* ── Checklist FG (template dos itens fixos) ──────────────────
   Itens que todo projeto novo recebe, editáveis na aba /checklist. O
   `createProject` COPIA estas linhas para project_points (is_default = true):
   editar o template só afeta projetos criados depois. */
export const checklistTemplateItems = pgTable("checklist_template_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  category: text("category").notNull(),
  title: text("title").notNull(),
  subtitle: text("subtitle"),
  // Chave estável da verificação (ex.: "seo_canonical"), para a automação.
  // Semeada pela migração 0014 e nunca alterada pela tela: sobrevive a
  // mudança de título. Item criado na aba nasce sem chave (null).
  checkKey: text("check_key").unique(),
  // "Como verificar": o critério de aceite do item.
  criterio: text("criterio"),
  displayOrder: integer("display_order").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  // E-mail FG de quem editou por último (somente exibição).
  updatedBy: text("updated_by"),
  // Para quais plataformas (PLATFORMS) e tipos de projeto (PROJECT_TYPES) o
  // item vale. Lista vazia = vale para todos (padrão dos itens existentes).
  // Filtro na criação do projeto: `templateItemApplies`.
  platforms: text("platforms").array().notNull().default(sql`'{}'::text[]`),
  projectTypes: text("project_types")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
});

/* ── Histórico do ponto (linha do tempo no detalhe) ───────────
   Um evento por alteração relevante (status, edição, mídia, Figma, triagem,
   responsável, reabertura), gravado no mesmo `db.batch` da alteração.
   Ator polimórfico como nos comentários (e-mail FG ou project_shares.id).
   Tipos FG-only (Figma, responsável) nunca chegam ao externo — ver
   lib/point-events.ts. Cascade: some junto com o ponto. */
export const pointEvents = pgTable(
  "point_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pointId: uuid("point_id")
      .notNull()
      .references(() => projectPoints.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    // Detalhes do evento (ex.: { from: "iniciado", to: "feito" }).
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    actorId: text("actor_id").notNull(),
    actorIsExternal: boolean("actor_is_external").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("idx_point_events_point").on(t.pointId, t.createdAt)]
);

/* ── Tokens de API (autenticação da extensão de navegador) ─── */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // Dono do token — as ações feitas via token são atribuídas a este usuário.
    email: text("email")
      .notNull()
      .references(() => users.email, { onDelete: "cascade" }),
    // Guardamos apenas o hash (SHA-256) — o token em claro é exibido uma vez.
    tokenHash: text("token_hash").notNull().unique(),
    label: text("label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("idx_api_tokens_email").on(t.email)]
);

/* ── Relations (para a query API do Drizzle) ──────────────── */
export const projectsRelations = relations(projects, ({ many, one }) => ({
  points: many(projectPoints),
  shares: many(projectShares),
  creator: one(users, {
    fields: [projects.createdBy],
    references: [users.email],
    relationName: "project_creator",
  }),
  dev: one(users, {
    fields: [projects.devEmail],
    references: [users.email],
    relationName: "project_dev",
  }),
  atendimento: one(users, {
    fields: [projects.atendimentoEmail],
    references: [users.email],
    relationName: "project_atendimento",
  }),
}));

export const projectPointsRelations = relations(projectPoints, ({ one }) => ({
  project: one(projects, {
    fields: [projectPoints.projectId],
    references: [projects.id],
  }),
}));

export const projectSharesRelations = relations(projectShares, ({ one }) => ({
  project: one(projects, {
    fields: [projectShares.projectId],
    references: [projects.id],
  }),
}));

/* ── Tipos inferidos ──────────────────────────────────────── */
export type User = typeof users.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type ProjectPoint = typeof projectPoints.$inferSelect;
export type NewProjectPoint = typeof projectPoints.$inferInsert;
export type ProjectShare = typeof projectShares.$inferSelect;
export type NewProjectShare = typeof projectShares.$inferInsert;
export type ApiToken = typeof apiTokens.$inferSelect;
export type NewApiToken = typeof apiTokens.$inferInsert;
export type PointComment = typeof pointComments.$inferSelect;
export type NewPointComment = typeof pointComments.$inferInsert;
export type ChecklistTemplateItem = typeof checklistTemplateItems.$inferSelect;
