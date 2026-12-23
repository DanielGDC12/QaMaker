"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { LinkifiedText } from "@/components/ui/LinkifiedText";
import { StatusDropdown } from "./StatusDropdown";
import { FigmaCheckbox } from "./FigmaCheckbox";
import {
  CATEGORIES,
  POINT_STATUS_META,
  canReopen,
  type PointStatus,
} from "@/lib/constants";
import { describeEvent, type PointEventView } from "@/lib/point-events";
import { isVideoUrl } from "@/lib/media";
import { ACCEPT_ATTR, firstClipboardImage } from "@/lib/image";
import { DEVICES, PRIORITIES } from "@/lib/point-fields";
import { TriageSelect } from "./TriageSelect";
import { DeviceBadge, PriorityBadge } from "./TriageBadges";
import { formatDateTime, formatRelativeTime } from "@/lib/format-date";
import { pointAuditLine } from "@/lib/point-audit";
import { useNow } from "@/lib/use-now";
import { POINT_TITLE_MAX, type PointDetailsInput } from "@/lib/point-details";
import type { ProjectPointWithActor, PointCommentView } from "@/lib/db/queries";
import {
  getPointActivityAction,
  addCommentAction,
  deleteCommentAction,
  type PointDetailsState,
} from "@/app/projetos/[id]/actions";
import styles from "./PointDetailModal.module.css";

/** Valores atuais do ponto como rascunho do formulário de edição. */
function toDraft(p: ProjectPointWithActor): PointDetailsInput {
  return { category: p.category, title: p.title, subtitle: p.subtitle ?? "" };
}

/** Identidade do visitante atual — para atribuir/apagar comentários. */
export interface Viewer {
  /** e-mail (FG) ou share.id (externo) — casa com `authorId` do comentário. */
  id: string;
  name: string;
  avatar: string | null;
  isExternal: boolean;
}

interface Props {
  point: ProjectPointWithActor;
  number: number;
  pending?: boolean;
  viewerType: "fg" | "external";
  /** Identidade do visitante (autor de novos comentários / dono na exclusão). */
  viewer: Viewer;
  /** true se o visitante pode editar este ponto (FG ou dono externo). */
  editable: boolean;
  /** Abre já no formulário de edição (botão "Editar" do card/lista). */
  initialEditing?: boolean;
  /** Salva página/título/descrição (otimista no board). */
  onSaveDetails: (input: PointDetailsInput) => Promise<PointDetailsState>;
  onStatusChange: (status: PointStatus) => void;
  /** De/para com o Figma — só passado para FG (o externo não vê o checkbox). */
  onInFigmaChange?: (inFigma: boolean) => void;
  /** Upload do print em andamento. */
  imageBusy?: boolean;
  /** Anexa/troca o print (arquivo ou Ctrl+V) — só se `editable`. */
  onImageFile?: (file: File) => void;
  /** Prioridade/dispositivo (salva na hora; só tem efeito se `editable`). */
  onTriageChange?: (input: { priority?: string | null; device?: string | null }) => void;
  /** Pessoas FG para o responsável pela correção. */
  users?: { email: string; name: string }[];
  /** Responsável pela correção — só passado para FG. */
  onAssigneeChange?: (email: string | null) => void;
  /** Reabre o ponto entregue (volta para Iniciado) com motivo opcional. */
  onReopen?: (reason: string) => void;
  onClose: () => void;
}

export function PointDetailModal({
  point,
  number,
  pending,
  viewerType,
  viewer,
  editable,
  initialEditing = false,
  onSaveDetails,
  onStatusChange,
  onInFigmaChange,
  imageBusy = false,
  onImageFile,
  onTriageChange,
  users = [],
  onAssigneeChange,
  onReopen,
  onClose,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [comments, setComments] = useState<PointCommentView[] | null>(null);
  const [events, setEvents] = useState<PointEventView[]>([]);
  // Linha do tempo: comentários + histórico; o filtro esconde os eventos.
  const [onlyComments, setOnlyComments] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [editing, setEditing] = useState(editable && initialEditing);
  const [draft, setDraft] = useState<PointDetailsInput>(() => toDraft(point));
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const titleRef = useRef<HTMLInputElement>(null);
  // "Agora" para o tempo relativo dos comentários: null no SSR/hidratação
  // (o modal pode vir aberto do servidor via ?ponto=) → data absoluta.
  const now = useNow();

  // Esc: no formulário, descarta a edição; fora dele, fecha o modal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!editing) onClose();
      else if (!saving) {
        setEditing(false);
        setEditError(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, editing, saving]);

  // Foca o título ao entrar no modo de edição.
  useEffect(() => {
    if (editing) titleRef.current?.focus();
  }, [editing]);

  // Ctrl+V com imagem na área de transferência anexa/troca o print (mesmo
  // fluxo do card: lib/image.ts + /api/upload). Colar texto segue normal.
  useEffect(() => {
    if (!onImageFile) return;
    const onPaste = (e: ClipboardEvent) => {
      const file = firstClipboardImage(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      onImageFile(file);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [onImageFile]);

  // Carrega comentários + histórico ao abrir e de novo sempre que o ponto
  // muda no servidor (updatedAt novo após uma action) — o evento recém-
  // gravado aparece na linha do tempo.
  const updatedKey = String(point.updatedAt);
  useEffect(() => {
    let alive = true;
    getPointActivityAction(point.projectId, point.id).then((res) => {
      if (!alive) return;
      if ("ok" in res) {
        setComments(res.comments);
        setEvents(res.events);
      } else setError(res.error);
    });
    return () => {
      alive = false;
    };
  }, [point.projectId, point.id, updatedKey]);

  function submit() {
    const text = body.trim();
    if (!text) return;
    setError(null);

    // Exibição otimista: o comentário aparece na hora, sem esperar o servidor.
    const tempId = `tmp-${Date.now()}`;
    const optimistic: PointCommentView = {
      id: tempId,
      body: text,
      createdAt: new Date(),
      authorId: viewer.id,
      authorIsExternal: viewer.isExternal,
      authorName: viewer.name,
      authorAvatar: viewer.avatar,
    };
    setComments((prev) => [...(prev ?? []), optimistic]);
    setBody("");

    startTransition(async () => {
      const res = await addCommentAction(point.projectId, point.id, text);
      if ("ok" in res) {
        setComments(res.comments); // reconcilia com o servidor (ids reais)
      } else {
        setError(res.error);
        setComments((prev) => prev?.filter((c) => c.id !== tempId) ?? prev);
        setBody(text); // devolve o texto para o usuário reenviar
      }
    });
  }

  function remove(commentId: string) {
    setError(null);
    // Remoção otimista.
    const snapshot = comments;
    setComments((prev) => prev?.filter((c) => c.id !== commentId) ?? prev);

    startTransition(async () => {
      const res = await deleteCommentAction(point.projectId, commentId);
      if ("ok" in res) setComments(res.comments);
      else {
        setError(res.error);
        setComments(snapshot); // reverte
      }
    });
  }

  function startEdit() {
    setDraft(toDraft(point));
    setEditError(null);
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setEditError(null);
  }

  function saveEdit() {
    if (saving) return;
    setEditError(null);
    startSaving(async () => {
      try {
        const res = await onSaveDetails(draft);
        if ("error" in res) setEditError(res.error);
        else setEditing(false);
      } catch {
        setEditError("Não foi possível salvar as alterações.");
      }
    });
  }

  // Ctrl/Cmd+Enter salva (útil na descrição, onde Enter quebra linha).
  function onEditKey(e: React.KeyboardEvent<HTMLFormElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      saveEdit();
    }
  }

  /** Só o autor apaga o próprio comentário (mesmo id e mesmo espaço FG/externo). */
  function canDelete(c: PointCommentView): boolean {
    return c.authorId === viewer.id && c.authorIsExternal === viewer.isExternal;
  }

  // Ctrl/Cmd+Enter envia.
  function onBodyKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  }

  const meta = POINT_STATUS_META[point.status];

  // Linha do tempo única, em ordem cronológica: comentários e eventos do
  // histórico (estes somem com "Só comentários").
  type FeedItem =
    | { kind: "comment"; at: number; c: PointCommentView }
    | { kind: "event"; at: number; e: PointEventView };
  const feed: FeedItem[] = [
    ...(comments ?? []).map((c) => ({
      kind: "comment" as const,
      at: new Date(c.createdAt).getTime(),
      c,
    })),
    ...(onlyComments ? [] : events).map((e) => ({
      kind: "event" as const,
      at: new Date(e.createdAt).getTime(),
      e,
    })),
  ].sort((a, b) => a.at - b.at);

  const renderComment = (c: PointCommentView) => (
    <li key={c.id} className={styles.comment}>
      <span className={styles.avatar} aria-hidden>
        {c.authorAvatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.authorAvatar} alt="" className={styles.avatarImg} />
        ) : (
          c.authorName.charAt(0).toUpperCase()
        )}
      </span>
      <div className={styles.commentBody}>
        <div className={styles.commentHead}>
          <span className={styles.commentAuthor}>{c.authorName}</span>
          <time
            className={styles.commentWhen}
            dateTime={new Date(c.createdAt).toISOString()}
            title={formatDateTime(c.createdAt)}
          >
            {now === null
              ? formatDateTime(c.createdAt)
              : formatRelativeTime(c.createdAt, now)}
          </time>
          {canDelete(c) && (
            <button
              type="button"
              className={styles.commentDel}
              onClick={() => remove(c.id)}
              disabled={isPending}
              aria-label="Excluir comentário"
              title="Excluir comentário"
            >
              ×
            </button>
          )}
        </div>
        <p className={styles.commentText}>
          <LinkifiedText text={c.body} />
        </p>
      </div>
    </li>
  );

  const showReopen = editable && !!onReopen && canReopen(point.status);
  function confirmReopen() {
    onReopen?.(reopenReason);
    setReopening(false);
    setReopenReason("");
  }
  const showQaCliente = viewerType === "fg" && point.createdByIsExternal;
  const audit = pointAuditLine(point);
  // Ponto legado com página fora da lista atual: mantém a opção dele no select.
  const categoryOptions: readonly string[] = (
    CATEGORIES as readonly string[]
  ).includes(point.category)
    ? CATEGORIES
    : [...CATEGORIES, point.category];

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={point.title}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Fechar"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>

        {point.errorImageUrl && isVideoUrl(point.errorImageUrl) && (
          <div className={styles.imgLink}>
            <video
              src={point.errorImageUrl}
              aria-label="Gravação do erro"
              className={styles.img}
              controls
              muted
              playsInline
              preload="metadata"
            />
          </div>
        )}
        {point.errorImageUrl && !isVideoUrl(point.errorImageUrl) && (
          <a
            href={point.errorImageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.imgLink}
            title="Abrir print em tamanho real"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={point.errorImageUrl}
              alt="Print do erro"
              className={styles.img}
            />
          </a>
        )}

        {onImageFile && (
          <div className={styles.mediaBar}>
            {imageBusy ? (
              <span className={styles.mediaBusy}>Enviando print…</span>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.mediaBtn}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path
                      d="M21 11.5l-8.6 8.6a5 5 0 01-7.1-7.1l8.6-8.6a3.3 3.3 0 014.7 4.7l-8.6 8.6a1.7 1.7 0 01-2.4-2.4l7.9-7.9"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  {point.errorImageUrl ? "Trocar print" : "Anexar print"}
                </button>
                <span className={styles.mediaHint}>
                  ou cole com <kbd>Ctrl</kbd>+<kbd>V</kbd>
                </span>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_ATTR}
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImageFile(file);
                e.target.value = "";
              }}
            />
          </div>
        )}

        <div className={styles.metaRow}>
          <span className={styles.num}>#{String(number).padStart(2, "0")}</span>
          <span className={styles.tag}>{point.category}</span>
          {point.isDefault && (
            <span
              className={styles.checklistTag}
              title="Item do checklist padrão da FG"
            >
              Checklist FG
            </span>
          )}
          {showQaCliente && (
            <span className={styles.qaCliente} title="Ponto criado pelo cliente">
              Qa Cliente
            </span>
          )}
          {point.createdViaExtension && (
            <span className={styles.extensao} title="Card criado pela extensão">
              Extensão
            </span>
          )}
          {editable && !editing && (
            <button type="button" className={styles.editBtn} onClick={startEdit}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M4 20h4L19 9a2.83 2.83 0 00-4-4L4 16v4zM13.5 6.5l4 4"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Editar
            </button>
          )}
        </div>

        {editing ? (
          <form
            className={styles.editForm}
            onSubmit={(e) => {
              e.preventDefault();
              saveEdit();
            }}
            onKeyDown={onEditKey}
          >
            <label className={styles.editLabel} htmlFor="edit-point-category">
              Página de QA
            </label>
            <select
              id="edit-point-category"
              className={styles.editInput}
              value={draft.category}
              onChange={(e) =>
                setDraft((d) => ({ ...d, category: e.target.value }))
              }
              disabled={saving}
            >
              {categoryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <label className={styles.editLabel} htmlFor="edit-point-title">
              Título <span className={styles.req}>*</span>
            </label>
            <input
              ref={titleRef}
              id="edit-point-title"
              className={styles.editInput}
              value={draft.title}
              onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              maxLength={POINT_TITLE_MAX}
              autoComplete="off"
              disabled={saving}
            />

            <label className={styles.editLabel} htmlFor="edit-point-subtitle">
              Descrição <span className={styles.optional}>(opcional)</span>
            </label>
            <textarea
              id="edit-point-subtitle"
              className={styles.editInput}
              value={draft.subtitle}
              onChange={(e) =>
                setDraft((d) => ({ ...d, subtitle: e.target.value }))
              }
              placeholder="O que verificar neste ponto"
              rows={4}
              disabled={saving}
            />

            {editError && <p className={styles.editErr}>{editError}</p>}

            <div className={styles.editActions}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={cancelEdit}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={saving || !draft.title.trim()}
              >
                {saving ? "Salvando…" : "Salvar"}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <h2 className={styles.title}>{point.title}</h2>
            <p className={styles.desc}>
              {point.subtitle?.trim() ? (
                <LinkifiedText text={point.subtitle} />
              ) : (
                "Sem descrição."
              )}
            </p>
            {point.criterio && (
              <div className={styles.criterio}>
                <h3 className={styles.criterioTitle}>Como verificar</h3>
                <p>
                  <LinkifiedText text={point.criterio} />
                </p>
              </div>
            )}
          </>
        )}

        {audit && (
          <p className={styles.audit}>
            {audit.verb} <strong>{audit.name}</strong> ·{" "}
            {formatDateTime(audit.at)}
          </p>
        )}

        {/* Triagem: prioridade e dispositivo (quem edita o ponto, inclusive
            o externo nos próprios) e responsável pela correção (só FG). */}
        {editable && onTriageChange ? (
          <div className={styles.triage}>
            <TriageSelect
              id="detail-priority"
              label="Prioridade"
              emptyLabel="Sem prioridade"
              options={PRIORITIES}
              value={point.priority}
              onChange={(v) => onTriageChange({ priority: v })}
            />
            <TriageSelect
              id="detail-device"
              label="Dispositivo"
              emptyLabel="Não informado"
              options={DEVICES}
              value={point.device}
              onChange={(v) => onTriageChange({ device: v })}
            />
            {onAssigneeChange && (
              <TriageSelect
                id="detail-assignee"
                label="Responsável"
                emptyLabel="Ninguém"
                options={users.map((u) => ({ value: u.email, label: u.name }))}
                value={point.assigneeEmail}
                onChange={onAssigneeChange}
              />
            )}
          </div>
        ) : (
          (point.priority || point.device) && (
            <div className={styles.triageStatic}>
              <PriorityBadge value={point.priority} />
              <DeviceBadge value={point.device} />
            </div>
          )
        )}

        {onInFigmaChange && (
          <div className={styles.figmaRow}>
            <FigmaCheckbox
              checked={point.inFigma}
              onChange={onInFigmaChange}
              label="Previsto no Figma inicial"
            />
            <span className={styles.figmaHint}>
              Desmarcado = fora do layout aprovado (pedido novo).
            </span>
          </div>
        )}

        {/* ── Atividade: comentários + histórico ─────────────── */}
        <section className={styles.comments}>
          <div className={styles.activityHead}>
            <h3 className={styles.commentsTitle}>
              Atividade
              {comments && comments.length > 0 && (
                <span className={styles.commentsCount} title="Comentários">
                  {comments.length}
                </span>
              )}
            </h3>
            {events.length > 0 && (
              <label className={styles.onlyComments}>
                <input
                  type="checkbox"
                  checked={onlyComments}
                  onChange={(e) => setOnlyComments(e.target.checked)}
                />
                Só comentários
              </label>
            )}
          </div>

          {comments === null ? (
            <p className={styles.commentsEmpty}>Carregando…</p>
          ) : feed.length === 0 ? (
            <p className={styles.commentsEmpty}>
              Nenhum comentário ainda. Use para informar ou justificar (ex.: por
              que ficou “Não possível”).
            </p>
          ) : (
            <ul className={styles.commentList}>
              {feed.map((item) =>
                item.kind === "event" ? (
                  <li key={`e-${item.e.id}`} className={styles.event}>
                    <span className={styles.eventDot} aria-hidden />
                    <span className={styles.eventText}>
                      <strong>{item.e.actorName}</strong> {describeEvent(item.e)}
                      {typeof item.e.data.reason === "string" && (
                        <span className={styles.eventReason}>
                          “{item.e.data.reason}”
                        </span>
                      )}
                    </span>
                    <time
                      className={styles.commentWhen}
                      dateTime={new Date(item.e.createdAt).toISOString()}
                      title={formatDateTime(item.e.createdAt)}
                    >
                      {now === null
                        ? formatDateTime(item.e.createdAt)
                        : formatRelativeTime(item.e.createdAt, now)}
                    </time>
                  </li>
                ) : (
                  renderComment(item.c)
                )
              )}
            </ul>
          )}
          <div className={styles.commentForm}>
            <textarea
              className={styles.commentInput}
              placeholder="Escreva um comentário…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={onBodyKey}
              rows={2}
              maxLength={2000}
            />
            <button
              type="button"
              className={styles.commentSend}
              onClick={submit}
              disabled={isPending || !body.trim()}
            >
              {isPending ? "Enviando…" : "Comentar"}
            </button>
          </div>
          {error && <p className={styles.commentErr}>{error}</p>}
        </section>

        {reopening && (
          // Reabrir: motivo opcional (vira comentário e vai no aviso).
          <div className={styles.reopenBox}>
            <label className={styles.reopenLabel} htmlFor="reopen-reason">
              Por que a validação reprovou? <span>(opcional)</span>
            </label>
            <textarea
              id="reopen-reason"
              className={styles.commentInput}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              rows={2}
              maxLength={2000}
              autoFocus
              placeholder="Ex.: o banner ainda corta no mobile"
            />
            <div className={styles.reopenActions}>
              <Button type="button" variant="ghost" size="sm" onClick={() => setReopening(false)}>
                Cancelar
              </Button>
              <Button type="button" variant="danger" size="sm" onClick={confirmReopen}>
                Reabrir ponto
              </Button>
            </div>
          </div>
        )}

        <div className={styles.footer}>
          <span className={styles.footerLabel}>Status</span>
          {showReopen && !reopening && (
            <button
              type="button"
              className={styles.reopenBtn}
              onClick={() => setReopening(true)}
              title="Validação reprovou: volta para Iniciado e avisa quem corrige"
            >
              ↺ Reabrir
            </button>
          )}
          {editable ? (
            <StatusDropdown
              value={point.status}
              isDefault={point.isDefault}
              pending={pending}
              onChange={onStatusChange}
            />
          ) : (
            <span
              className={styles.statusStatic}
              style={{ color: meta.color }}
            >
              <span
                className={styles.statusDot}
                style={{ background: meta.color }}
              />
              {meta.label}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
