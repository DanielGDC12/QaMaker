import { eq, asc, desc, sql, and, isNull, inArray, notInArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "./index";
import {
  projects,
  projectPoints,
  projectShares,
  users,
  apiTokens,
  pointComments,
  pointEvents,
  projectReportLinks,
  checklistTemplateItems,
} from "./schema";
import {
  CLOSED_STATUSES,
  DONE_STATUSES,
  EXCLUDED_STATUSES,
  type PointStatus,
  type Category,
} from "@/lib/constants";
import {
  templateItemApplies,
  type ChecklistItemInput,
} from "@/lib/checklist-template";
import type { Actor } from "@/lib/auth-guard";
import { actorDisplayName } from "@/lib/point-audit";
import { HIDDEN_USER_EMAILS } from "@/lib/hidden-users";
import type { ProjectRole } from "@/lib/project-roles";
import { groupOpenByAssignee } from "@/lib/dashboard";
import type { ProjectInfo } from "@/lib/project-fields";
import type { Device, Priority } from "@/lib/point-fields";
import type { PointEventInput, PointEventView } from "@/lib/point-events";

/* ── Usuários ─────────────────────────────────────────────── */
export async function upsertUser(u: {
  email: string;
  name: string;
  avatarUrl?: string | null;
}) {
  await db
    .insert(users)
    .values({ email: u.email, name: u.name, avatarUrl: u.avatarUrl ?? null })
    .onConflictDoUpdate({
      target: users.email,
      set: { name: u.name, avatarUrl: u.avatarUrl ?? null },
    });
}

/**
 * Usuários FG para o seletor de responsável, ordenados por nome. Contas que
 * não são pessoas (`HIDDEN_USER_EMAILS`, ex.: "Smoke Test") ficam de fora.
 */
export async function listUsers(): Promise<
  { email: string; name: string }[]
> {
  return db
    .select({ email: users.email, name: users.name })
    .from(users)
    .where(notInArray(users.email, [...HIDDEN_USER_EMAILS]))
    .orderBy(asc(users.name));
}

/* ── Projetos: lista com progresso agregado ───────────────── */
export interface ProjectWithProgress {
  id: string;
  name: string;
  createdAt: Date;
  createdBy: string;
  platform: string | null;
  devEmail: string | null;
  atendimentoEmail: string | null;
  devName: string | null;
  atendimentoName: string | null;
  total: number;
  done: number;
  pct: number;
}

/**
 * Agregados de progresso em SQL, montados das mesmas constantes de
 * `calcProgress`: "não se aplica" sai do total; feito/não possível contam.
 */
const progressTotalSql = sql<number>`count(${projectPoints.id}) filter (where ${notInArray(projectPoints.status, [...EXCLUDED_STATUSES])})`;
const progressDoneSql = sql<number>`count(${projectPoints.id}) filter (where ${inArray(projectPoints.status, [...DONE_STATUSES])})`;

export async function listProjectsWithProgress(): Promise<
  ProjectWithProgress[]
> {
  const doneFilter = progressDoneSql;
  const totalCount = progressTotalSql;
  const devUser = alias(users, "dev_user");
  const atendimentoUser = alias(users, "atendimento_user");

  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      createdAt: projects.createdAt,
      createdBy: projects.createdBy,
      platform: projects.platform,
      devEmail: projects.devEmail,
      atendimentoEmail: projects.atendimentoEmail,
      devName: devUser.name,
      atendimentoName: atendimentoUser.name,
      total: totalCount,
      done: doneFilter,
    })
    .from(projects)
    .leftJoin(projectPoints, eq(projectPoints.projectId, projects.id))
    .leftJoin(devUser, eq(projects.devEmail, devUser.email))
    .leftJoin(atendimentoUser, eq(projects.atendimentoEmail, atendimentoUser.email))
    .groupBy(projects.id, devUser.name, atendimentoUser.name)
    .orderBy(desc(projects.createdAt));

  return rows.map((r) => {
    const total = Number(r.total);
    const done = Number(r.done);
    return {
      ...r,
      total,
      done,
      pct: total === 0 ? 0 : Math.round((done / total) * 100),
    };
  });
}

/**
 * Contagem de pontos totais vs. auditados de um projeto (para detectar a
 * transição para 100% nas notificações). Espelha a lógica de `calcProgress`.
 */
export async function getProjectProgress(
  projectId: string
): Promise<{ total: number; done: number }> {
  const [row] = await db
    .select({ total: progressTotalSql, done: progressDoneSql })
    .from(projectPoints)
    .where(eq(projectPoints.projectId, projectId));
  return { total: Number(row?.total ?? 0), done: Number(row?.done ?? 0) };
}

/** Nome do projeto (barato, para compor mensagens de notificação). */
export async function getProjectName(id: string): Promise<string | null> {
  const [row] = await db
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, id));
  return row?.name ?? null;
}

/* ── Projeto individual + pontos ──────────────────────────── */
export async function getProject(id: string) {
  const [row] = await db.select().from(projects).where(eq(projects.id, id));
  return row ?? null;
}

/**
 * Define (ou remove) o Dev ou o Atendimento do projeto. `email` null
 * desatribui. A validação de que o e-mail existe em `users` fica na action.
 */
export async function setProjectRole(
  projectId: string,
  role: ProjectRole,
  email: string | null
) {
  await db
    .update(projects)
    .set(role === "dev" ? { devEmail: email } : { atendimentoEmail: email })
    .where(eq(projects.id, projectId));
}

/**
 * Grava plataforma e links do projeto (null remove). Os valores já chegam
 * validados por `parseProjectInfo` na action que chama.
 */
export async function setProjectInfo(projectId: string, info: ProjectInfo) {
  await db.update(projects).set(info).where(eq(projects.id, projectId));
}

/** True se o e-mail corresponde a um usuário FG existente. */
export async function userExists(email: string): Promise<boolean> {
  const [row] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.email, email));
  return Boolean(row);
}

export async function getProjectPoint(pointId: string) {
  const [row] = await db
    .select()
    .from(projectPoints)
    .where(eq(projectPoints.id, pointId));
  return row ?? null;
}

/**
 * Ponto enriquecido com nome/avatar de quem criou e de quem alterou por
 * último: `share.displayName` para o ator externo, `users.name` para FG (com
 * a parte local do e-mail como último recurso) — ver `actorDisplayName`.
 * `wasUpdated` = houve alteração depois da criação (ver lib/point-audit.ts).
 */
export type ProjectPointWithActor = typeof projectPoints.$inferSelect & {
  createdByName: string | null;
  createdByAvatarUrl: string | null;
  updatedByName: string | null;
  updatedByAvatarUrl: string | null;
  wasUpdated: boolean;
  commentCount: number;
  /** Responsável pela correção (users.name) — null para o externo. */
  assigneeName: string | null;
  assigneeAvatarUrl: string | null;
};

/**
 * Pontos de um projeto, filtrados por ator:
 * - FG vê tudo;
 * - externo vê SÓ pontos criados por atores externos (de qualquer share do
 *   projeto — não só os próprios; a restrição de "só os próprios" vale para
 *   editar/excluir, não para visualizar).
 *
 * `created_by`/`updated_by` são polimórficos (e-mail FG ou share.id uuid);
 * o cast `::text` no JOIN permite casar o uuid do share sem erro de tipo
 * (e-mails simplesmente não casam com nenhum uuid → nome do share null).
 *
 * `wasUpdated`: `updated_by` só é gravado em alterações (criar não conta).
 * Pontos do checklist criados antes dessa regra têm o criador do projeto em
 * `updated_by`, mas `updated_at` idêntico ao `created_at` do projeto (os dois
 * inserts vão no mesmo `db.batch`) — esses também contam como não alterados.
 */
export async function getProjectPoints(
  projectId: string,
  actor: Actor
): Promise<ProjectPointWithActor[]> {
  const createdByShare = alias(projectShares, "created_by_share");
  const updatedByShare = alias(projectShares, "updated_by_share");
  const createdByUser = alias(users, "created_by_user");
  const updatedByUser = alias(users, "updated_by_user");
  const assigneeUser = alias(users, "assignee_user");

  const rows = await db
    .select({
      id: projectPoints.id,
      projectId: projectPoints.projectId,
      category: projectPoints.category,
      title: projectPoints.title,
      subtitle: projectPoints.subtitle,
      criterio: projectPoints.criterio,
      displayOrder: projectPoints.displayOrder,
      status: projectPoints.status,
      errorImageUrl: projectPoints.errorImageUrl,
      notes: projectPoints.notes,
      updatedAt: projectPoints.updatedAt,
      createdBy: projectPoints.createdBy,
      createdByIsExternal: projectPoints.createdByIsExternal,
      createdViaExtension: projectPoints.createdViaExtension,
      isDefault: projectPoints.isDefault,
      inFigma: projectPoints.inFigma,
      updatedBy: projectPoints.updatedBy,
      assigneeEmail: projectPoints.assigneeEmail,
      priority: projectPoints.priority,
      device: projectPoints.device,
      reopenCount: projectPoints.reopenCount,
      assigneeName: assigneeUser.name,
      assigneeAvatarUrl: assigneeUser.avatarUrl,
      createdByShareName: createdByShare.displayName,
      createdByUserName: createdByUser.name,
      createdByAvatarUrl: createdByUser.avatarUrl,
      updatedByShareName: updatedByShare.displayName,
      updatedByUserName: updatedByUser.name,
      updatedByAvatarUrl: updatedByUser.avatarUrl,
      wasUpdated: sql<boolean>`(${projectPoints.updatedBy} is not null and not (${projectPoints.isDefault} and ${projectPoints.updatedAt} <= ${projects.createdAt}))`,
      commentCount: sql<number>`(select count(*)::int from ${pointComments} where ${pointComments.pointId} = ${projectPoints.id})`,
    })
    .from(projectPoints)
    .innerJoin(projects, eq(projects.id, projectPoints.projectId))
    .leftJoin(
      createdByShare,
      sql`${projectPoints.createdBy} = ${createdByShare.id}::text`
    )
    .leftJoin(
      updatedByShare,
      sql`${projectPoints.updatedBy} = ${updatedByShare.id}::text`
    )
    .leftJoin(createdByUser, eq(projectPoints.createdBy, createdByUser.email))
    .leftJoin(updatedByUser, eq(projectPoints.updatedBy, updatedByUser.email))
    .leftJoin(assigneeUser, eq(projectPoints.assigneeEmail, assigneeUser.email))
    .where(
      actor.type === "fg"
        ? eq(projectPoints.projectId, projectId)
        : and(
            eq(projectPoints.projectId, projectId),
            eq(projectPoints.createdByIsExternal, true)
          )
    )
    .orderBy(asc(projectPoints.displayOrder));

  return rows.map(
    ({
      createdByShareName,
      createdByUserName,
      updatedByShareName,
      updatedByUserName,
      ...r
    }) => ({
      ...r,
      createdByName: actorDisplayName(
        r.createdBy,
        createdByShareName,
        createdByUserName
      ),
      updatedByName: actorDisplayName(
        r.updatedBy,
        updatedByShareName,
        updatedByUserName
      ),
      // Marcações internas da FG nem chegam ao externo: "Previsto no Figma" e
      // o responsável pela correção (prioridade/dispositivo ele vê).
      inFigma: actor.type === "fg" ? r.inFigma : false,
      assigneeEmail: actor.type === "fg" ? r.assigneeEmail : null,
      assigneeName: actor.type === "fg" ? r.assigneeName : null,
      assigneeAvatarUrl: actor.type === "fg" ? r.assigneeAvatarUrl : null,
    })
  );
}

/* ── Criar projeto já com o checklist padrão ───────────────
   Os pontos são uma CÓPIA do template (checklist_template_items) no momento
   da criação. O id é gerado aqui (e não pelo `defaultRandom()` do banco) para
   que os dois inserts caibam num único `db.batch()` — o driver neon-http não
   suporta `db.transaction()`, mas o batch vai numa só requisição
   transacional, então nunca sobra projeto sem pontos (nem pontos sem
   projeto). Só entram os itens que valem para a plataforma e o tipo do
   projeto (`templateItemApplies`; sem plataforma/tipo informado = todos). */
export async function createProject(
  name: string,
  createdBy: string,
  // A extensão (/api/ext/projects) cria só com nome; a UI manda plataforma,
  // tipo, links e responsáveis (já validados na action).
  extra: Partial<ProjectInfo> & {
    devEmail?: string | null;
    atendimentoEmail?: string | null;
  } = {}
): Promise<string> {
  const id = crypto.randomUUID();
  const template = (await listChecklistTemplate()).filter((item) =>
    templateItemApplies(item, {
      platform: extra.platform ?? null,
      projectType: extra.projectType ?? null,
    })
  );
  const insertProject = db
    .insert(projects)
    .values({ id, name, createdBy, ...extra });

  // Nenhum item aplicável (ou template vazio): o projeto nasce sem pontos —
  // o Drizzle não aceita insert com lista vazia.
  if (template.length === 0) {
    await insertProject;
    return id;
  }

  await db.batch([
    insertProject,
    db.insert(projectPoints).values(
      template.map((p, i) => ({
        projectId: id,
        category: p.category,
        title: p.title,
        subtitle: p.subtitle,
        criterio: p.criterio,
        displayOrder: i + 1,
        createdBy,
        createdByIsExternal: false,
        // Marca a origem: estes são os únicos pontos da coluna "Checklist FG".
        isDefault: true,
        // updated_by fica nulo: criar não é alterar ("Atualizado por" só
        // aparece depois de uma mudança real — ver lib/point-audit.ts).
      }))
    ),
  ]);

  return id;
}

/* ── Atualizar um ponto do projeto ────────────────────────── */
export async function updateProjectPoint(
  pointId: string,
  patch: {
    status?: PointStatus;
    category?: string;
    title?: string;
    subtitle?: string | null;
    errorImageUrl?: string | null;
    notes?: string | null;
    inFigma?: boolean;
    priority?: Priority | null;
    device?: Device | null;
    assigneeEmail?: string | null;
  },
  updatedBy: string,
  /**
   * Histórico: o evento vai no MESMO `db.batch` da alteração (uma
   * requisição transacional — neon-http não tem `db.transaction()`), então
   * nunca há alteração sem registro nem registro sem alteração.
   * `incrementReopen` soma 1 ao contador de reaberturas no mesmo UPDATE.
   */
  history?: {
    event: PointEventInput;
    actor: { id: string; isExternal: boolean };
    incrementReopen?: boolean;
  }
) {
  const update = db
    .update(projectPoints)
    .set({
      ...patch,
      ...(history?.incrementReopen
        ? { reopenCount: sql`${projectPoints.reopenCount} + 1` }
        : {}),
      updatedBy,
      updatedAt: new Date(),
    })
    .where(eq(projectPoints.id, pointId))
    .returning();

  if (!history) {
    const [row] = await update;
    return row ?? null;
  }

  const [rows] = await db.batch([
    update,
    db.insert(pointEvents).values({
      pointId,
      type: history.event.type,
      data: history.event.data,
      actorId: history.actor.id,
      actorIsExternal: history.actor.isExternal,
    }),
  ]);
  return rows[0] ?? null;
}

/** Linha do tempo do ponto: eventos com o nome do ator (FG ou externo). */
export async function listPointEvents(pointId: string): Promise<PointEventView[]> {
  const actorShare = alias(projectShares, "event_actor_share");
  const actorUser = alias(users, "event_actor_user");
  const rows = await db
    .select({
      id: pointEvents.id,
      type: pointEvents.type,
      data: pointEvents.data,
      createdAt: pointEvents.createdAt,
      actorId: pointEvents.actorId,
      shareName: actorShare.displayName,
      userName: actorUser.name,
    })
    .from(pointEvents)
    .leftJoin(actorUser, eq(pointEvents.actorId, actorUser.email))
    .leftJoin(actorShare, sql`${pointEvents.actorId} = ${actorShare.id}::text`)
    .where(eq(pointEvents.pointId, pointId))
    .orderBy(asc(pointEvents.createdAt));

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    data: r.data,
    createdAt: r.createdAt,
    actorName: actorDisplayName(r.actorId, r.shareName, r.userName) ?? "Alguém",
  }));
}

/** Nome de um usuário FG (para gravar no evento de atribuição). */
export async function getUserName(email: string): Promise<string | null> {
  const [row] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.email, email));
  return row?.name ?? null;
}

/**
 * Maior `display_order` do projeto, ignorando o filtro por ator. Necessário
 * porque o ator externo só *enxerga* os pontos externos: derivar a próxima
 * ordem da lista visível colidiria com os pontos do checklist padrão.
 */
export async function getMaxDisplayOrder(projectId: string): Promise<number> {
  const [row] = await db
    .select({
      max: sql<number | null>`max(${projectPoints.displayOrder})`,
    })
    .from(projectPoints)
    .where(eq(projectPoints.projectId, projectId));
  return Number(row?.max ?? 0);
}

/* ── Adicionar ponto manual a um projeto ──────────────────── */
export async function addProjectPoint(
  projectId: string,
  data: {
    category: Category;
    title: string;
    subtitle?: string | null;
    displayOrder: number;
    errorImageUrl?: string | null;
    inFigma?: boolean;
    priority?: Priority | null;
    device?: Device | null;
    assigneeEmail?: string | null;
  },
  /** Autor: `id` = e-mail FG ou share.id; `isExternal` marca a origem. */
  author: { id: string; isExternal: boolean }
) {
  const [row] = await db
    .insert(projectPoints)
    .values({
      projectId,
      ...data,
      createdBy: author.id,
      createdByIsExternal: author.isExternal,
      // updated_by nulo até a 1ª alteração ("Criado por" na UI).
    })
    .returning();
  return row;
}

export async function deleteProjectPoint(pointId: string) {
  const [row] = await db
    .delete(projectPoints)
    .where(eq(projectPoints.id, pointId))
    .returning({ errorImageUrl: projectPoints.errorImageUrl });
  return row ?? null;
}

/* ── Checklist FG (template dos itens fixos) ──────────────── */

/** Itens do template na ordem em que viram pontos de um projeto novo. */
export async function listChecklistTemplate() {
  return db
    .select()
    .from(checklistTemplateItems)
    .orderBy(
      asc(checklistTemplateItems.displayOrder),
      asc(checklistTemplateItems.createdAt)
    );
}

/** Insere um item no fim do template (maior display_order + 1, no próprio SQL). */
export async function addChecklistTemplateItem(
  data: ChecklistItemInput,
  updatedBy: string
) {
  const [row] = await db
    .insert(checklistTemplateItems)
    .values({
      ...data,
      displayOrder: sql`(select coalesce(max(${checklistTemplateItems.displayOrder}), 0) + 1 from ${checklistTemplateItems})`,
      updatedBy,
    })
    .returning();
  return row;
}

export async function updateChecklistTemplateItem(
  id: string,
  data: ChecklistItemInput,
  updatedBy: string
) {
  const [row] = await db
    .update(checklistTemplateItems)
    .set({ ...data, updatedBy, updatedAt: new Date() })
    .where(eq(checklistTemplateItems.id, id))
    .returning();
  return row ?? null;
}

export async function deleteChecklistTemplateItem(id: string) {
  await db
    .delete(checklistTemplateItems)
    .where(eq(checklistTemplateItems.id, id));
}

/** Troca a posição de dois itens (um batch = uma requisição transacional). */
export async function swapChecklistTemplateOrder(
  a: { id: string; displayOrder: number },
  b: { id: string; displayOrder: number }
) {
  await db.batch([
    db
      .update(checklistTemplateItems)
      .set({ displayOrder: b.displayOrder })
      .where(eq(checklistTemplateItems.id, a.id)),
    db
      .update(checklistTemplateItems)
      .set({ displayOrder: a.displayOrder })
      .where(eq(checklistTemplateItems.id, b.id)),
  ]);
}

/* ── Acessos externos (project_shares) ────────────────────── */

/** Cria um share já com o token hasheado. Retorna a linha criada. */
export async function createShareRow(data: {
  projectId: string;
  displayName: string;
  contactNote?: string | null;
  tokenHash: string;
  createdBy: string;
}) {
  const [row] = await db
    .insert(projectShares)
    .values({
      projectId: data.projectId,
      displayName: data.displayName,
      contactNote: data.contactNote ?? null,
      tokenHash: data.tokenHash,
      createdBy: data.createdBy,
    })
    .returning();
  return row;
}

/** Busca um share ATIVO pelo hash do token (usado na redenção do link). */
export async function getShareByTokenHash(tokenHash: string) {
  const [row] = await db
    .select()
    .from(projectShares)
    .where(
      and(
        eq(projectShares.tokenHash, tokenHash),
        sql`${projectShares.revokedAt} is null`
      )
    );
  return row ?? null;
}

/** Busca um share por id (usado na re-checagem de revogação por requisição). */
export async function getShareById(id: string) {
  const [row] = await db
    .select()
    .from(projectShares)
    .where(eq(projectShares.id, id));
  return row ?? null;
}

/** Lista os shares de um projeto (ativos e revogados), mais recentes primeiro. */
export async function listSharesForProject(projectId: string) {
  return db
    .select()
    .from(projectShares)
    .where(eq(projectShares.projectId, projectId))
    .orderBy(desc(projectShares.createdAt));
}

/** Revoga (soft-delete) um share. Retorna a linha atualizada (ou null). */
export async function revokeShareRow(shareId: string) {
  const [row] = await db
    .update(projectShares)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(projectShares.id, shareId),
        sql`${projectShares.revokedAt} is null`
      )
    )
    .returning();
  return row ?? null;
}

/* ── Deletar projeto (retorna URLs de imagem para limpar Blob) ── */
export async function deleteProject(projectId: string): Promise<string[]> {
  const imgs = await db
    .select({ url: projectPoints.errorImageUrl })
    .from(projectPoints)
    .where(
      and(
        eq(projectPoints.projectId, projectId),
        // apenas os que têm imagem
        sql`${projectPoints.errorImageUrl} is not null`
      )
    );
  // cascade remove os project_points automaticamente
  await db.delete(projects).where(eq(projects.id, projectId));
  return imgs.map((i) => i.url).filter((u): u is string => Boolean(u));
}

/* ══════════════════════════════════════════════════════════════
   Extensão de navegador (/api/ext/*)
   ══════════════════════════════════════════════════════════════ */

/** Lista simples de projetos (id + nome) para o seletor da extensão. */
export async function listProjectsBasic(): Promise<
  { id: string; name: string }[]
> {
  return db
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .orderBy(desc(projects.createdAt));
}

/**
 * Cria um "card" (ponto manual) a partir da extensão, já com imagem e descrição.
 * O autor é sempre um usuário FG (dono do token), logo `isExternal` = false.
 * A descrição vai para `subtitle` (campo que a UI exibe como descrição do ponto).
 * `createdViaExtension` marca a origem para a tag "Extensão". O ponto entra no
 * fim da lista (maior display_order + 1).
 */
export async function createExtensionCard(
  projectId: string,
  data: {
    category: Category;
    title: string;
    description: string | null;
    errorImageUrl: string;
    // Triagem opcional (a extensão atual não envia → null).
    priority?: Priority | null;
    device?: Device | null;
    assigneeEmail?: string | null;
  },
  createdBy: string
) {
  const displayOrder = (await getMaxDisplayOrder(projectId)) + 1;
  const [row] = await db
    .insert(projectPoints)
    .values({
      projectId,
      category: data.category,
      title: data.title,
      subtitle: data.description,
      displayOrder,
      status: "pendente",
      errorImageUrl: data.errorImageUrl,
      priority: data.priority ?? null,
      device: data.device ?? null,
      assigneeEmail: data.assigneeEmail ?? null,
      createdBy,
      createdByIsExternal: false,
      createdViaExtension: true,
      // updated_by nulo até a 1ª alteração ("Criado por" na UI).
    })
    .returning();
  return row;
}

/* ── Tokens de API (autenticação da extensão) ─────────────── */

/** Persiste um novo token (recebe já o hash) e retorna o registro. */
export async function createApiToken(data: {
  email: string;
  tokenHash: string;
  label: string;
}) {
  const [row] = await db.insert(apiTokens).values(data).returning();
  return row;
}

/** Tokens ativos de um usuário (revogados ficam de fora). */
export async function listApiTokens(email: string) {
  return db
    .select({
      id: apiTokens.id,
      label: apiTokens.label,
      createdAt: apiTokens.createdAt,
      lastUsedAt: apiTokens.lastUsedAt,
    })
    .from(apiTokens)
    .where(and(eq(apiTokens.email, email), isNull(apiTokens.revokedAt)))
    .orderBy(desc(apiTokens.createdAt));
}

/** Marca um token como revogado (só o dono pode revogar o próprio). */
export async function revokeApiToken(id: string, email: string) {
  await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, id), eq(apiTokens.email, email)));
}

/**
 * Resolve um token (por hash) para o e-mail do dono, se válido e não revogado.
 * Atualiza `lastUsedAt` (best-effort) e retorna o e-mail, ou null.
 */
export async function resolveApiToken(
  tokenHash: string
): Promise<string | null> {
  const [row] = await db
    .select({ id: apiTokens.id, email: apiTokens.email })
    .from(apiTokens)
    .where(and(eq(apiTokens.tokenHash, tokenHash), isNull(apiTokens.revokedAt)));
  if (!row) return null;
  try {
    await db
      .update(apiTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiTokens.id, row.id));
  } catch {
    // atualização de telemetria não deve derrubar a autenticação
  }
  return row.email;
}

/* ── Comentários por ponto ────────────────────────────────── */

/** Comentário já com o nome/avatar do autor resolvido (FG ou externo). */
export interface PointCommentView {
  id: string;
  body: string;
  createdAt: Date;
  authorId: string;
  authorIsExternal: boolean;
  authorName: string;
  authorAvatar: string | null;
}

/** Lista os comentários de um ponto (mais antigos primeiro), com autor. */
export async function listPointComments(
  pointId: string
): Promise<PointCommentView[]> {
  const authorShare = alias(projectShares, "comment_author_share");
  const rows = await db
    .select({
      id: pointComments.id,
      body: pointComments.body,
      createdAt: pointComments.createdAt,
      authorId: pointComments.authorId,
      authorIsExternal: pointComments.authorIsExternal,
      fgName: users.name,
      fgAvatar: users.avatarUrl,
      extName: authorShare.displayName,
    })
    .from(pointComments)
    .leftJoin(users, eq(pointComments.authorId, users.email))
    .leftJoin(authorShare, sql`${pointComments.authorId} = ${authorShare.id}::text`)
    .where(eq(pointComments.pointId, pointId))
    .orderBy(asc(pointComments.createdAt));

  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: r.createdAt,
    authorId: r.authorId,
    authorIsExternal: r.authorIsExternal,
    authorName:
      r.extName ?? r.fgName ?? r.authorId.split("@")[0] ?? "Desconhecido",
    authorAvatar: r.authorIsExternal ? null : r.fgAvatar ?? null,
  }));
}

/** Insere um comentário e retorna a linha crua. */
export async function addPointComment(data: {
  pointId: string;
  authorId: string;
  authorIsExternal: boolean;
  body: string;
}) {
  const [row] = await db.insert(pointComments).values(data).returning();
  return row;
}

/** Busca um comentário por id (para checagem de posse na exclusão). */
export async function getPointComment(id: string) {
  const [row] = await db
    .select()
    .from(pointComments)
    .where(eq(pointComments.id, id));
  return row ?? null;
}

/** Exclui um comentário. */
export async function deletePointComment(id: string) {
  await db.delete(pointComments).where(eq(pointComments.id, id));
}

/* ══════════════════════════════════════════════════════════════
   Relatório de QA
   ══════════════════════════════════════════════════════════════ */

/**
 * Todos os comentários dos pontos de um projeto, numa consulta só (o
 * relatório lista todos — evita uma consulta por ponto). Agrupados por
 * ponto, mais antigos primeiro.
 */
export async function listProjectComments(
  projectId: string
): Promise<Map<string, PointCommentView[]>> {
  const authorShare = alias(projectShares, "report_comment_share");
  const rows = await db
    .select({
      id: pointComments.id,
      pointId: pointComments.pointId,
      body: pointComments.body,
      createdAt: pointComments.createdAt,
      authorId: pointComments.authorId,
      authorIsExternal: pointComments.authorIsExternal,
      fgName: users.name,
      fgAvatar: users.avatarUrl,
      extName: authorShare.displayName,
    })
    .from(pointComments)
    .innerJoin(projectPoints, eq(projectPoints.id, pointComments.pointId))
    .leftJoin(users, eq(pointComments.authorId, users.email))
    .leftJoin(authorShare, sql`${pointComments.authorId} = ${authorShare.id}::text`)
    .where(eq(projectPoints.projectId, projectId))
    .orderBy(asc(pointComments.createdAt));

  const byPoint = new Map<string, PointCommentView[]>();
  for (const r of rows) {
    const list = byPoint.get(r.pointId) ?? [];
    list.push({
      id: r.id,
      body: r.body,
      createdAt: r.createdAt,
      authorId: r.authorId,
      authorIsExternal: r.authorIsExternal,
      authorName: actorDisplayName(r.authorId, r.extName, r.fgName) ?? "Desconhecido",
      authorAvatar: r.authorIsExternal ? null : r.fgAvatar ?? null,
    });
    byPoint.set(r.pointId, list);
  }
  return byPoint;
}

/** Cria um link público do relatório (já com o hash do token). */
export async function createReportLink(data: {
  projectId: string;
  tokenHash: string;
  options: Record<string, unknown>;
  createdBy: string;
}) {
  const [row] = await db.insert(projectReportLinks).values(data).returning();
  return row;
}

/** Links do relatório de um projeto (ativos e revogados), mais novos primeiro. */
export async function listReportLinks(projectId: string) {
  return db
    .select()
    .from(projectReportLinks)
    .where(eq(projectReportLinks.projectId, projectId))
    .orderBy(desc(projectReportLinks.createdAt));
}

/** Link ATIVO pelo hash do token (a página pública confere a cada acesso). */
export async function getReportLinkByTokenHash(tokenHash: string) {
  const [row] = await db
    .select()
    .from(projectReportLinks)
    .where(
      and(
        eq(projectReportLinks.tokenHash, tokenHash),
        isNull(projectReportLinks.revokedAt)
      )
    );
  return row ?? null;
}

/** Revoga um link do relatório (só se for deste projeto e ainda ativo). */
export async function revokeReportLink(projectId: string, linkId: string) {
  await db
    .update(projectReportLinks)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(projectReportLinks.id, linkId),
        eq(projectReportLinks.projectId, projectId),
        isNull(projectReportLinks.revokedAt)
      )
    );
}

/**
 * Mantém `projects.completed_at`: marca a data em que o projeto chegou a
 * 100% (preserva a primeira) e limpa se ele deixar de estar completo. Um
 * UPDATE só, com o progresso calculado no próprio SQL (mesmas regras de
 * `calcProgress`). Chamado depois de mudar status, criar ou excluir ponto.
 */
export async function syncProjectCompletion(projectId: string) {
  const total = sql`(select count(*) from ${projectPoints} where ${projectPoints.projectId} = ${projectId} and ${notInArray(projectPoints.status, [...EXCLUDED_STATUSES])})`;
  const done = sql`(select count(*) from ${projectPoints} where ${projectPoints.projectId} = ${projectId} and ${inArray(projectPoints.status, [...DONE_STATUSES])})`;
  await db
    .update(projects)
    .set({
      completedAt: sql`case when ${total} > 0 and ${done} = ${total} then coalesce(${projects.completedAt}, now()) else null end`,
    })
    .where(eq(projects.id, projectId));
}

/* ══════════════════════════════════════════════════════════════
   Painel geral (/painel)
   ══════════════════════════════════════════════════════════════ */

export interface DashboardProject {
  id: string;
  name: string;
  createdAt: Date;
  completedAt: Date | null;
  devName: string | null;
  total: number;
  done: number;
  open: number;
  pct: number;
  lastPointUpdate: Date | null;
  lastComment: Date | null;
  lastEvent: Date | null;
}

/**
 * Dados do painel em poucas consultas agregadas (sem N+1): projetos com
 * progresso, abertos e últimas atividades; abertos por responsável
 * efetivo (`groupOpenByAssignee`); pontos por página. "Aberto" = não resolvido (fora de
 * CLOSED_STATUSES).
 */
export async function getDashboardData() {
  const closed = [...CLOSED_STATUSES];
  const devUser = alias(users, "dash_dev_user");
  const assignee = alias(users, "dash_assignee");

  const [projectRows, commentRows, eventRows, byAssignee, byCategory] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        createdAt: projects.createdAt,
        completedAt: projects.completedAt,
        devName: devUser.name,
        total: progressTotalSql,
        done: progressDoneSql,
        open: sql<number>`count(${projectPoints.id}) filter (where ${notInArray(projectPoints.status, closed)})`,
        lastPointUpdate: sql<Date | null>`max(${projectPoints.updatedAt})`,
      })
      .from(projects)
      .leftJoin(projectPoints, eq(projectPoints.projectId, projects.id))
      .leftJoin(devUser, eq(projects.devEmail, devUser.email))
      .groupBy(projects.id, devUser.name)
      .orderBy(asc(projects.name)),
    db
      .select({
        projectId: projectPoints.projectId,
        last: sql<Date | null>`max(${pointComments.createdAt})`,
      })
      .from(pointComments)
      .innerJoin(projectPoints, eq(projectPoints.id, pointComments.pointId))
      .groupBy(projectPoints.projectId),
    db
      .select({
        projectId: projectPoints.projectId,
        last: sql<Date | null>`max(${pointEvents.createdAt})`,
      })
      .from(pointEvents)
      .innerJoin(projectPoints, eq(projectPoints.id, pointEvents.pointId))
      .groupBy(projectPoints.projectId),
    db
      .select({
        assigneeEmail: projectPoints.assigneeEmail,
        assigneeName: assignee.name,
        devEmail: projects.devEmail,
        devName: devUser.name,
        open: sql<number>`count(*)`,
      })
      .from(projectPoints)
      .innerJoin(projects, eq(projects.id, projectPoints.projectId))
      .leftJoin(devUser, eq(projects.devEmail, devUser.email))
      .leftJoin(assignee, eq(projectPoints.assigneeEmail, assignee.email))
      .where(notInArray(projectPoints.status, closed))
      .groupBy(
        projectPoints.assigneeEmail,
        assignee.name,
        projects.devEmail,
        devUser.name
      ),
    db
      .select({
        category: projectPoints.category,
        total: sql<number>`count(*)`,
        open: sql<number>`count(*) filter (where ${notInArray(projectPoints.status, closed)})`,
      })
      .from(projectPoints)
      .groupBy(projectPoints.category)
      .orderBy(desc(sql`count(*)`)),
  ]);

  const lastComment = new Map(commentRows.map((r) => [r.projectId, r.last]));
  const lastEvent = new Map(eventRows.map((r) => [r.projectId, r.last]));
  // O driver HTTP devolve agregados como string — normaliza números/datas.
  const toDate = (d: unknown) => (d ? new Date(d as string) : null);

  const projectsData: DashboardProject[] = projectRows.map((r) => {
    const total = Number(r.total);
    const done = Number(r.done);
    return {
      id: r.id,
      name: r.name,
      createdAt: r.createdAt,
      completedAt: r.completedAt,
      devName: r.devName,
      total,
      done,
      open: Number(r.open),
      pct: total === 0 ? 0 : Math.round((done / total) * 100),
      lastPointUpdate: toDate(r.lastPointUpdate),
      lastComment: toDate(lastComment.get(r.id)),
      lastEvent: toDate(lastEvent.get(r.id)),
    };
  });

  return {
    projects: projectsData,
    openByAssignee: groupOpenByAssignee(
      byAssignee.map((r) => ({ ...r, open: Number(r.open) }))
    ),
    byCategory: byCategory.map((r) => ({
      category: r.category,
      total: Number(r.total),
      open: Number(r.open),
    })),
  };
}
