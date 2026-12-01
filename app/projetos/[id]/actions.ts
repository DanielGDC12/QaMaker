"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { headers } from "next/headers";
import { del } from "@vercel/blob";
import {
  requireFGUser,
  requireProjectActor,
  AccessDeniedError,
  type Actor,
} from "@/lib/auth-guard";
import {
  getProjectPoint,
  syncProjectCompletion,
  getMaxDisplayOrder,
  addProjectPoint,
  updateProjectPoint,
  deleteProjectPoint,
  deleteProject,
  listPointComments,
  addPointComment,
  getPointComment,
  deletePointComment,
  setProjectRole,
  setProjectInfo,
  getProjectProgress,
  getProjectName,
  getProject,
  getUserName,
  listPointEvents,
  type PointCommentView,
} from "@/lib/db/queries";
import type { ProjectPoint } from "@/lib/db/schema";
import { notifyProjectTeam, notifyUser, type SlackMessage } from "@/lib/slack";
import {
  isProjectRole,
  PROJECT_ROLE_META,
  reopenRecipient,
  type ProjectRole,
} from "@/lib/project-roles";
import { visibleEvents, type PointEventView } from "@/lib/point-events";
import { parseProjectInfo, type ProjectInfoInput } from "@/lib/project-fields";
import {
  parseDevice,
  parsePriority,
  type Device,
  type Priority,
} from "@/lib/point-fields";
import { parseAssignableUser } from "@/lib/assignable-user";
import { confirmsProjectName } from "@/lib/project-delete";
import { parsePointDetails, type PointDetailsInput } from "@/lib/point-details";
import {
  appOriginFromHeaders,
  pointStatusChangedMessage,
  newPointMessage,
  projectCompletedMessage,
  pointAssignedMessage,
  pointReopenedMessage,
} from "@/lib/slack-messages";
import {
  POINT_STATUSES,
  DONE_STATUSES,
  CLOSED_STATUSES,
  CATEGORIES,
  canReopen,
  canSetStatus,
  isReopening,
  FEITO_REQUIRES_VALIDATION_MESSAGE,
  type PointStatus,
  type Category,
} from "@/lib/constants";

export interface AddPointState {
  error?: string;
  ok?: boolean;
  pointId?: string;
}

/** Identificador do ator para gravação (e-mail FG ou share.id externo). */
function actorId(actor: Actor): string {
  return actor.type === "fg" ? actor.email : actor.shareId;
}

/** Ator no formato do histórico (point_events). */
function actorRef(actor: Actor): { id: string; isExternal: boolean } {
  return { id: actorId(actor), isExternal: actor.type === "external" };
}

/** Nome de exibição do ator para as notificações (e-mail FG ou nome externo). */
function actorLabel(actor: Actor): string {
  return actor.type === "fg" ? actor.email : actor.displayName;
}

/**
 * E-mail do ator, se FG — usado como `skipEmail` para não notificar o
 * responsável sobre a própria ação. Ator externo nunca é responsável → null.
 */
function actorEmail(actor: Actor): string | null {
  return actor.type === "fg" ? actor.email : null;
}

/**
 * Garante que o ator pode MUTAR este ponto. FG pode tudo; externo só os
 * pontos que ele mesmo criou. Também confere que o ponto é do projeto.
 * Lança AccessDeniedError se não puder.
 */
function assertCanMutate(
  actor: Actor,
  point: ProjectPoint | null,
  projectId: string
): asserts point is ProjectPoint {
  if (!point || point.projectId !== projectId) throw new AccessDeniedError();
  if (actor.type === "external") {
    if (!point.createdByIsExternal || point.createdBy !== actor.shareId) {
      throw new AccessDeniedError();
    }
  }
}

/**
 * Cria um ponto de QA no projeto, escolhendo a página (categoria). O ponto
 * entra no fim da lista da sua página (display_order = maior atual + 1).
 * A imagem de erro é opcional e já vem enviada (URL do Blob) — o upload é
 * feito no cliente antes de chamar esta action, para a criação ser atômica.
 * Retorna o `pointId` criado. Permitido para FG e ator externo. Prioridade e
 * dispositivo valem para os dois; "Previsto no Figma" e o responsável pela
 * correção só são lidos para FG (o externo nem os vê).
 */
export async function addPoint(
  projectId: string,
  formData: FormData
): Promise<AddPointState> {
  const actor = await requireProjectActor(projectId);
  const isFG = actor.type === "fg";

  const category = String(formData.get("category") ?? "") as Category;
  const title = String(formData.get("title") ?? "").trim();
  const subtitle = String(formData.get("subtitle") ?? "").trim();
  const rawImage = String(formData.get("errorImageUrl") ?? "").trim();
  // Só aceitamos URL de Blob (https) vinda do nosso próprio endpoint de upload.
  const errorImageUrl = rawImage.startsWith("https://") ? rawImage : null;
  const inFigma = isFG && formData.get("inFigma") === "on";

  if (!CATEGORIES.includes(category)) return { error: "Página inválida." };
  if (!title) return { error: "Informe o título do ponto." };
  if (title.length > 200) return { error: "Título muito longo." };

  const priority = parsePriority(formData.get("priority"));
  if (!priority.ok) return { error: priority.error };
  const device = parseDevice(formData.get("device"));
  if (!device.ok) return { error: device.error };
  const assignee = isFG
    ? await parseAssignableUser(formData.get("assigneeEmail"))
    : ({ ok: true, value: null } as const);
  if (!assignee.ok) return { error: "Responsável inválido." };

  const nextOrder = (await getMaxDisplayOrder(projectId)) + 1;

  const point = await addProjectPoint(
    projectId,
    {
      category,
      title,
      subtitle: subtitle || null,
      displayOrder: nextOrder,
      errorImageUrl,
      inFigma,
      priority: priority.value,
      device: device.value,
      assigneeEmail: assignee.value,
    },
    { id: actorId(actor), isExternal: actor.type === "external" }
  );
  // Ponto novo (aberto) tira o projeto de 100%.
  await syncProjectCompletion(projectId);

  // Notifica Dev e Atendimento e, se houver, o responsável pela correção
  // (best-effort, após a resposta; ninguém é avisado da própria ação).
  const origin = appOriginFromHeaders(await headers());
  const projectName = (await getProjectName(projectId)) ?? "Projeto";
  const skipEmail = actorEmail(actor);
  after(() =>
    notifyProjectTeam(
      projectId,
      newPointMessage({
        origin,
        projectId,
        projectName,
        actorName: actorLabel(actor),
        pointTitle: title,
      }),
      { skipEmail }
    )
  );
  if (assignee.value) {
    const assigneeEmail = assignee.value;
    after(() =>
      notifyUser(
        assigneeEmail,
        pointAssignedMessage({
          origin,
          projectId,
          projectName,
          actorName: actorLabel(actor),
          pointId: point.id,
          pointTitle: title,
        }),
        { skipEmail }
      )
    );
  }

  revalidatePath(`/projetos/${projectId}`);
  return { ok: true, pointId: point.id };
}

/** Exclui um ponto do projeto, removendo o blob da imagem de erro (se houver). */
export async function deletePoint(projectId: string, pointId: string) {
  const actor = await requireProjectActor(projectId);

  const point = await getProjectPoint(pointId);
  assertCanMutate(actor, point, projectId);

  const removed = await deleteProjectPoint(pointId);
  // Excluir o último ponto aberto pode concluir o projeto (e vice-versa).
  await syncProjectCompletion(projectId);

  if (removed?.errorImageUrl) {
    try {
      await del(removed.errorImageUrl);
    } catch {
      // blob órfão não quebra o fluxo; limpeza periódica resolve.
    }
  }
  revalidatePath(`/projetos/${projectId}`);
}

export type PointStatusState = { ok: true } | { error: string };

/**
 * Altera o status de um ponto. Registra updated_by (trilha de auditoria).
 * Aplica a regra de fluxo (`canSetStatus`: ponto avulso só vai para Feito a
 * partir de Aguardando validação; item do Checklist FG pode ir direto)
 * também aqui — o board já bloqueia, isto cobre corrida/forja.
 * Devolve `{ error }` legível (erro lançado em action chega genérico ao
 * cliente em produção).
 */
export async function updatePointStatus(
  projectId: string,
  pointId: string,
  status: PointStatus
): Promise<PointStatusState> {
  const actor = await requireProjectActor(projectId);
  if (!POINT_STATUSES.includes(status)) {
    return { error: "Status inválido." };
  }

  const point = await getProjectPoint(pointId);
  assertCanMutate(actor, point, projectId);

  return changePointStatus(projectId, actor, point, status, null);
}

/**
 * Reabre um ponto entregue ("Aguardando validação" ou "Feito") reprovado na
 * validação: volta para "Iniciado", soma 1 no contador de reaberturas,
 * registra no histórico (com o motivo, que também vira comentário) e avisa o
 * responsável pela correção (ou o Dev). Mesma posse de status.
 */
export async function reopenPointAction(
  projectId: string,
  pointId: string,
  reason: string
): Promise<PointStatusState> {
  try {
    const actor = await requireProjectActor(projectId);
    const point = await getProjectPoint(pointId);
    assertCanMutate(actor, point, projectId);
    if (!canReopen(point.status)) {
      return { error: "Só dá para reabrir um ponto entregue (Aguardando validação ou Feito)." };
    }
    const text = reason.trim();
    if (text.length > 2000) return { error: "Motivo muito longo (máx. 2000)." };
    return await changePointStatus(projectId, actor, point, "iniciado", text || null);
  } catch {
    return { error: "Não foi possível reabrir o ponto." };
  }
}

/**
 * Núcleo de toda mudança de status (dropdown, arraste, "Reabrir"): regra de
 * fluxo, histórico, reabertura e notificações — num lugar só, para os três
 * caminhos se comportarem igual.
 */
async function changePointStatus(
  projectId: string,
  actor: Actor,
  point: ProjectPoint,
  status: PointStatus,
  reopenReason: string | null
): Promise<PointStatusState> {
  const previousStatus = point.status;
  if (status === previousStatus) return { ok: true };
  // `point` vem do banco: isDefault é o real, não o que o cliente diz.
  if (!canSetStatus(point, status)) {
    return { error: FEITO_REQUIRES_VALIDATION_MESSAGE };
  }

  // Entregue → Iniciado/Pendente = reprovado na validação: conta como
  // reabertura, seja pelo botão, pelo dropdown ou pelo arraste.
  const reopening = isReopening(previousStatus, status);
  const reopenCount = point.reopenCount + (reopening ? 1 : 0);
  await updateProjectPoint(point.id, { status }, actorId(actor), {
    event: reopening
      ? {
          type: "reopened",
          data: {
            from: previousStatus,
            to: status,
            count: reopenCount,
            ...(reopenReason ? { reason: reopenReason } : {}),
          },
        }
      : { type: "status", data: { from: previousStatus, to: status } },
    actor: actorRef(actor),
    incrementReopen: reopening,
  });
  // Marca/limpa a data em que o projeto chegou a 100% (painel).
  await syncProjectCompletion(projectId);
  if (reopening && reopenReason) {
    await addPointComment({
      pointId: point.id,
      authorId: actorId(actor),
      authorIsExternal: actor.type === "external",
      body: `Reaberto: ${reopenReason}`,
    });
  }

  // Notificações (best-effort, após a resposta; ninguém é avisado da
  // própria ação).
  const origin = appOriginFromHeaders(await headers());
  const projectName = (await getProjectName(projectId)) ?? "Projeto";
  const skipEmail = actorEmail(actor);
  const base = { origin, projectId, projectName, actorName: actorLabel(actor) };

  if (reopening) {
    // Reabertura → quem corrige: o responsável pela correção, senão o Dev.
    const project = await getProject(projectId);
    const to = reopenRecipient({
      assigneeEmail: point.assigneeEmail,
      devEmail: project?.devEmail ?? null,
    });
    const message = pointReopenedMessage({
      ...base,
      pointId: point.id,
      pointTitle: point.title,
      count: reopenCount,
      reason: reopenReason,
    });
    after(() => notifyUser(to, message, { skipEmail }));
  } else {
    // Dev + Atendimento: entrada em "Aguardando validação", conclusão (Feito/
    // Não possível) e projeto concluído. Fechar o último ponto aberto — mesmo
    // com "Não se aplica", que sai do total — conclui o projeto.
    let message: SlackMessage | null = null;
    const closesPoint =
      !CLOSED_STATUSES.includes(previousStatus) && CLOSED_STATUSES.includes(status);
    if (closesPoint) {
      const { total, done } = await getProjectProgress(projectId);
      if (total > 0 && done === total) message = projectCompletedMessage(base);
    }
    if (!message && (DONE_STATUSES.includes(status) || status === "aguardando_validacao")) {
      message = pointStatusChangedMessage({ ...base, pointTitle: point.title, status });
    }
    if (message) {
      const m = message;
      after(() => notifyProjectTeam(projectId, m, { skipEmail }));
    }
  }

  revalidatePath(`/projetos/${projectId}`);
  return { ok: true };
}

export type PointDetailsState = { ok: true } | { error: string };

/**
 * Edita página, título e descrição de um ponto (mesma posse de status/excluir:
 * FG em tudo, externo só nos próprios). Não mexe em `is_default`: um ponto do
 * checklist editado continua sendo do checklist — e o template não muda.
 */
export async function updatePointDetailsAction(
  projectId: string,
  pointId: string,
  input: PointDetailsInput
): Promise<PointDetailsState> {
  try {
    const actor = await requireProjectActor(projectId);
    const point = await getProjectPoint(pointId);
    assertCanMutate(actor, point, projectId);

    const parsed = parsePointDetails(input, point.category);
    if (!parsed.ok) return { error: parsed.error };

    const fields = (["category", "title", "subtitle"] as const).filter(
      (f) => (parsed.value[f] ?? null) !== (point[f] ?? null)
    );
    if (fields.length === 0) return { ok: true }; // nada mudou

    await updateProjectPoint(pointId, parsed.value, actorId(actor), {
      event: { type: "edited", data: { fields } },
      actor: actorRef(actor),
    });
  } catch {
    return { error: "Não foi possível salvar as alterações." };
  }

  revalidatePath(`/projetos/${projectId}`);
  return { ok: true };
}

/**
 * Marca/desmarca o ponto como "previsto no Figma inicial" (de/para de escopo).
 * SOMENTE FG — classificação interna; nunca use requireProjectActor aqui.
 */
export async function setPointInFigma(
  projectId: string,
  pointId: string,
  inFigma: boolean
) {
  const user = await requireFGUser();

  const point = await getProjectPoint(pointId);
  if (!point || point.projectId !== projectId) throw new AccessDeniedError();

  const next = inFigma === true;
  if (point.inFigma === next) return;
  await updateProjectPoint(pointId, { inFigma: next }, user.email, {
    event: { type: "figma", data: { to: next } }, // FG-only no histórico
    actor: { id: user.email, isExternal: false },
  });
  revalidatePath(`/projetos/${projectId}`);
}

/**
 * Persiste (ou remove) a URL da imagem de erro de um ponto.
 * Ao trocar/remover, deleta o blob antigo (best-effort).
 */
export async function setPointImage(
  projectId: string,
  pointId: string,
  url: string | null
) {
  const actor = await requireProjectActor(projectId);

  const current = await getProjectPoint(pointId);
  assertCanMutate(actor, current, projectId);
  const oldUrl = current.errorImageUrl ?? null;
  if (oldUrl === url) return;

  await updateProjectPoint(pointId, { errorImageUrl: url }, actorId(actor), {
    event: {
      type: "media",
      data: { action: url === null ? "removed" : oldUrl ? "replaced" : "added" },
    },
    actor: actorRef(actor),
  });

  if (oldUrl && oldUrl !== url) {
    try {
      await del(oldUrl);
    } catch {
      // blob órfão não quebra o fluxo; limpeza periódica resolve.
    }
  }
  revalidatePath(`/projetos/${projectId}`);
}

export interface ProjectRoleState {
  error?: string;
  ok?: boolean;
}

/**
 * Define ou remove o Dev ou o Atendimento do projeto. String vazia desatribui.
 * SOMENTE FG — nunca use requireProjectActor aqui. Valida o papel e que o
 * e-mail é de um usuário FG existente (o seletor só oferece esses, mas
 * revalidamos no servidor).
 */
export async function setProjectRoleAction(
  projectId: string,
  role: ProjectRole,
  email: string
): Promise<ProjectRoleState> {
  try {
    await requireFGUser();
    if (!isProjectRole(role)) return { error: "Papel inválido." };

    const user = await parseAssignableUser(email);
    if (!user.ok) return { error: "Usuário inválido." };

    await setProjectRole(projectId, role, user.value);
    revalidatePath(`/projetos/${projectId}`);
    revalidatePath("/projetos");
    return { ok: true };
  } catch {
    return {
      error: `Não foi possível definir o ${PROJECT_ROLE_META[role]?.label ?? "responsável"}.`,
    };
  }
}

export interface ProjectInfoState {
  error?: string;
  ok?: boolean;
}

/**
 * Salva plataforma e links do projeto (loja, tarefa, Figma, Admin — campo
 * vazio remove). SOMENTE FG — nunca use requireProjectActor aqui: o externo
 * não vê esses dados.
 */
export async function setProjectInfoAction(
  projectId: string,
  input: ProjectInfoInput
): Promise<ProjectInfoState> {
  try {
    await requireFGUser();

    const info = parseProjectInfo(input);
    if (!info.ok) return { error: info.error };

    await setProjectInfo(projectId, info.value);
    revalidatePath(`/projetos/${projectId}`);
    revalidatePath("/projetos");
    return { ok: true };
  } catch {
    return { error: "Não foi possível salvar os dados do projeto." };
  }
}

export type PointFieldsState = { ok: true } | { error: string };

/**
 * Prioridade e/ou dispositivo de um ponto (null limpa). Mesma posse de
 * status/excluir: FG em tudo, externo só nos próprios pontos.
 */
export async function updatePointFieldsAction(
  projectId: string,
  pointId: string,
  input: { priority?: string | null; device?: string | null }
): Promise<PointFieldsState> {
  try {
    const actor = await requireProjectActor(projectId);
    const point = await getProjectPoint(pointId);
    assertCanMutate(actor, point, projectId);

    const patch: { priority?: Priority | null; device?: Device | null } = {};
    const changes: Record<string, { from: string | null; to: string | null }> = {};
    if (input.priority !== undefined) {
      const p = parsePriority(input.priority ?? "");
      if (!p.ok) return { error: p.error };
      if (p.value !== point.priority) {
        patch.priority = p.value;
        changes.priority = { from: point.priority, to: p.value };
      }
    }
    if (input.device !== undefined) {
      const d = parseDevice(input.device ?? "");
      if (!d.ok) return { error: d.error };
      if (d.value !== point.device) {
        patch.device = d.value;
        changes.device = { from: point.device, to: d.value };
      }
    }
    if (Object.keys(patch).length === 0) return { ok: true }; // nada mudou

    await updateProjectPoint(pointId, patch, actorId(actor), {
      event: { type: "triage", data: changes },
      actor: actorRef(actor),
    });
  } catch {
    return { error: "Não foi possível salvar." };
  }
  revalidatePath(`/projetos/${projectId}`);
  return { ok: true };
}

/**
 * Define ou remove o responsável pela correção do ponto ("" remove).
 * SOMENTE FG — nunca use requireProjectActor aqui: o externo nem vê o campo.
 * Avisa a pessoa atribuída no Slack (exceto quando ela mesma se atribuiu).
 */
export async function setPointAssigneeAction(
  projectId: string,
  pointId: string,
  email: string
): Promise<PointFieldsState> {
  let assigned: { email: string; title: string; actor: string } | null = null;
  try {
    const user = await requireFGUser();
    const point = await getProjectPoint(pointId);
    if (!point || point.projectId !== projectId) throw new AccessDeniedError();

    const next = await parseAssignableUser(email);
    if (!next.ok) return { error: "Responsável inválido." };
    if (next.value === point.assigneeEmail) return { ok: true };

    // Nome gravado no evento (FG-only no histórico).
    const toName = next.value ? await getUserName(next.value) : null;
    await updateProjectPoint(pointId, { assigneeEmail: next.value }, user.email, {
      event: { type: "assignee", data: { to: next.value, toName } },
      actor: { id: user.email, isExternal: false },
    });
    if (next.value) {
      assigned = { email: next.value, title: point.title, actor: user.email };
    }
  } catch {
    return { error: "Não foi possível definir o responsável." };
  }

  if (assigned) {
    const { email: to, title, actor } = assigned;
    const origin = appOriginFromHeaders(await headers());
    const projectName = (await getProjectName(projectId)) ?? "Projeto";
    after(() =>
      notifyUser(
        to,
        pointAssignedMessage({
          origin,
          projectId,
          projectName,
          actorName: actor,
          pointId,
          pointTitle: title,
        }),
        { skipEmail: actor }
      )
    );
  }

  revalidatePath(`/projetos/${projectId}`);
  return { ok: true };
}

/* ══════════════════════════════════════════════════════════════
   Comentários por ponto (card)
   ══════════════════════════════════════════════════════════════ */

export type CommentsState =
  | { ok: true; comments: PointCommentView[] }
  | { error: string };

/**
 * Garante que o ator pode VER este ponto (e, portanto, seus comentários).
 * FG vê tudo; externo só pontos criados por atores externos. Confere também
 * que o ponto pertence ao projeto.
 */
function assertCanView(
  actor: Actor,
  point: ProjectPoint | null,
  projectId: string
): asserts point is ProjectPoint {
  if (!point || point.projectId !== projectId) throw new AccessDeniedError();
  if (actor.type === "external" && !point.createdByIsExternal) {
    throw new AccessDeniedError();
  }
}

/** Lista os comentários de um ponto (com autor resolvido). */
export type ActivityState =
  | { ok: true; comments: PointCommentView[]; events: PointEventView[] }
  | { error: string };

/**
 * Linha do tempo do ponto: comentários + histórico. Só para quem pode ver o
 * ponto (`assertCanView`); para o externo, eventos FG-only (Figma,
 * responsável) ficam de fora (`visibleEvents`).
 */
export async function getPointActivityAction(
  projectId: string,
  pointId: string
): Promise<ActivityState> {
  try {
    const actor = await requireProjectActor(projectId);
    const point = await getProjectPoint(pointId);
    assertCanView(actor, point, projectId);
    const [comments, events] = await Promise.all([
      listPointComments(pointId),
      listPointEvents(pointId),
    ]);
    return { ok: true, comments, events: visibleEvents(events, actor.type) };
  } catch {
    return { error: "Não foi possível carregar o histórico." };
  }
}

/** Adiciona um comentário ao ponto. Retorna a lista atualizada. */
export async function addCommentAction(
  projectId: string,
  pointId: string,
  body: string
): Promise<CommentsState> {
  try {
    const actor = await requireProjectActor(projectId);
    const point = await getProjectPoint(pointId);
    assertCanView(actor, point, projectId);

    const text = body.trim();
    if (!text) return { error: "Escreva um comentário." };
    if (text.length > 2000) return { error: "Comentário muito longo (máx. 2000)." };

    await addPointComment({
      pointId,
      authorId: actorId(actor),
      authorIsExternal: actor.type === "external",
      body: text,
    });

    revalidatePath(`/projetos/${projectId}`);
    return { ok: true, comments: await listPointComments(pointId) };
  } catch {
    return { error: "Não foi possível enviar o comentário." };
  }
}

/**
 * Exclui um comentário — SOMENTE o próprio autor pode (nem FG apaga o de
 * terceiros). Retorna a lista atualizada do ponto.
 */
export async function deleteCommentAction(
  projectId: string,
  commentId: string
): Promise<CommentsState> {
  try {
    const actor = await requireProjectActor(projectId);

    const comment = await getPointComment(commentId);
    if (!comment) return { error: "Comentário não encontrado." };

    const point = await getProjectPoint(comment.pointId);
    assertCanView(actor, point, projectId);

    // Só o autor: id igual E mesmo "espaço" (FG vs externo). E-mails e UUIDs
    // são disjuntos, mas a checagem de isExternal é defesa extra.
    const isAuthor =
      comment.authorId === actorId(actor) &&
      comment.authorIsExternal === (actor.type === "external");
    if (!isAuthor) throw new AccessDeniedError();

    await deletePointComment(commentId);
    revalidatePath(`/projetos/${projectId}`);
    return { ok: true, comments: await listPointComments(comment.pointId) };
  } catch {
    return { error: "Não foi possível excluir o comentário." };
  }
}

export interface DeleteProjectState {
  error?: string;
}

/**
 * Exclui o projeto e todos os seus pontos (cascade), removendo os blobs
 * das imagens de erro. Redireciona para a lista ao final.
 * Exige o nome do projeto digitado (o diálogo já confere; revalidamos aqui).
 * SOMENTE FG — nunca use requireProjectActor aqui.
 */
export async function deleteProjectAction(
  projectId: string,
  typedName: string
): Promise<DeleteProjectState> {
  await requireFGUser();

  const name = await getProjectName(projectId);
  if (name === null) return { error: "Projeto não encontrado." };
  if (!confirmsProjectName(typedName, name)) {
    return { error: "Digite o nome do projeto exatamente como aparece." };
  }

  const imageUrls = await deleteProject(projectId);

  if (imageUrls.length > 0) {
    try {
      await del(imageUrls);
    } catch {
      // blobs órfãos não quebram a exclusão; limpeza periódica resolve.
    }
  }

  revalidatePath("/projetos");
  redirect("/projetos");
}
