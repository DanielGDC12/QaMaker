"use client";

import {
  useEffect,
  useOptimistic,
  startTransition,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type MouseEvent,
} from "react";
import { ProgressBar, Pill } from "@/components/ui";
import { PointCard } from "./PointCard";
import { PointDetailModal, type Viewer } from "./PointDetailModal";
import { StatusDropdown } from "./StatusDropdown";
import { FigmaCheckbox } from "./FigmaCheckbox";
import { shouldOpenFromClick } from "./click-target";
import {
  replaceUrlParams,
  readStoredView,
  storeView,
  subscribeStoredView,
  type BoardView,
} from "./url-state";
import { Toast } from "@/components/ui/Toast";
import { LinkifiedText } from "@/components/ui/LinkifiedText";
import { formatDateTime } from "@/lib/format-date";
import { pointAuditLine } from "@/lib/point-audit";
import {
  calcProgress,
  CATEGORIES,
  POINT_STATUS_META,
  BOARD_COLUMN_ORDER,
  CHECKLIST_COLUMN,
  boardColumnOf,
  boardColumnMeta,
  statusForDrop,
  canSetStatus,
  excludedCountLabel,
  FEITO_REQUIRES_VALIDATION_MESSAGE,
  type BoardColumn,
  type PointStatus,
} from "@/lib/constants";
import type { ProjectPointWithActor } from "@/lib/db/queries";
import {
  parsePointDetails,
  type PointDetails,
  type PointDetailsInput,
} from "@/lib/point-details";
import {
  updatePointStatus,
  updatePointDetailsAction,
  deletePoint,
  setPointInFigma,
  setPointImage,
  updatePointFieldsAction,
  setPointAssigneeAction,
  reopenPointAction,
  type PointDetailsState,
} from "@/app/projetos/[id]/actions";
import { validateImageFile } from "@/lib/image";
import {
  activeFilterCount,
  EMPTY_FILTERS,
  isOutOfScope,
  matchesPointFilters,
  pointFiltersToParams,
  type PointFilters,
} from "@/lib/point-filters";
import { uploadImageFile } from "./upload-image";
import { boardGridTemplate, columnMinWidth } from "./board-layout";
import { CommentCount } from "./CommentCount";
import { PointFiltersBar } from "./PointFiltersBar";
import {
  AssigneeBadge,
  DeviceBadge,
  PriorityBadge,
  ReopenBadge,
} from "./TriageBadges";
import styles from "./PointsBoard.module.css";

interface Props {
  projectId: string;
  initialPoints: ProjectPointWithActor[];
  viewerType: "fg" | "external";
  /** share.id do visitante externo (para decidir posse); null se FG. */
  currentShareId: string | null;
  /** Identidade do visitante (autor de comentários). */
  viewer: Viewer;
  /** ?view= da URL (null = sem parâmetro → preferência salva ou Kanban). */
  initialView?: BoardView | null;
  /** ?ponto= da URL: abre o modal desse ponto, se visível para o ator. */
  initialPointId?: string | null;
  /** Filtros vindos da URL (já sem os FG-only, para o externo). */
  initialFilters?: PointFilters;
  /** Pessoas FG (responsável pela correção). Vazio para o externo. */
  users?: { email: string; name: string }[];
}

type Action =
  | { type: "status"; id: string; status: PointStatus }
  | { type: "figma"; id: string; inFigma: boolean }
  | { type: "details"; id: string; details: PointDetails }
  | { type: "image"; id: string; url: string | null }
  | {
      type: "triage";
      id: string;
      patch: Partial<
        Pick<ProjectPointWithActor, "priority" | "device" | "assigneeEmail" | "assigneeName" | "assigneeAvatarUrl" | "reopenCount">
      >;
    }
  | { type: "delete"; id: string };

/** Índice da página na ordem canônica; desconhecidas vão para o fim. */
function catOrder(cat: string) {
  const i = CATEGORIES.indexOf(cat as (typeof CATEGORIES)[number]);
  return i === -1 ? CATEGORIES.length : i;
}

export function PointsBoard({
  projectId,
  initialPoints,
  viewerType,
  currentShareId,
  viewer,
  initialView = null,
  initialPointId = null,
  initialFilters = EMPTY_FILTERS,
  users = [],
}: Props) {
  const [points, applyOptimistic] = useOptimistic(
    initialPoints,
    (state: ProjectPointWithActor[], action: Action) => {
      if (action.type === "delete")
        return state.filter((p) => p.id !== action.id);
      const patch =
        action.type === "status"
          ? { status: action.status }
          : action.type === "figma"
            ? { inFigma: action.inFigma }
            : action.type === "image"
              ? { errorImageUrl: action.url }
              : action.type === "triage"
                ? action.patch
                : action.details;
      return state.map((p) => (p.id === action.id ? { ...p, ...patch } : p));
    }
  );
  const isFG = viewerType === "fg";
  const [pendingId, setPendingId] = useState<string | null>(null);
  // Pontos com upload de print em andamento (overlay "Enviando…").
  const [uploadingIds, setUploadingIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // Filtros (página/chip, status, responsável, prioridade, dispositivo, fora
  // do Figma) — vêm da URL e voltam para ela (ver efeito abaixo).
  const [filters, setFilters] = useState<PointFilters>(initialFilters);
  const activeCategory = filters.category ?? "todos";
  function setActiveCategory(cat: string) {
    setFilters((f) => ({ ...f, category: cat === "todos" ? null : cat }));
  }
  // Kanban/Lista: a URL (?view=) manda; sem ela, vale a última escolha deste
  // navegador (localStorage — lida só no cliente; o SSR usa Kanban).
  const [chosenView, setChosenView] = useState<BoardView | null>(initialView);
  const storedView = useSyncExternalStore(
    subscribeStoredView,
    readStoredView,
    () => null
  );
  const view: BoardView = chosenView ?? storedView ?? "kanban";
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<BoardColumn | null>(null);
  // ?ponto=<id> abre o modal — só se o ponto estiver na lista do ator (o
  // externo recebe apenas pontos externos; os demais são ignorados).
  const [openId, setOpenId] = useState<string | null>(() =>
    initialPointId && initialPoints.some((p) => p.id === initialPointId)
      ? initialPointId
      : null
  );
  // O modal abre direto no formulário quando o usuário clica em "Editar".
  const [openEditing, setOpenEditing] = useState(false);

  function openPoint(pointId: string, editing = false) {
    setOpenId(pointId);
    setOpenEditing(editing);
  }

  function changeView(next: BoardView) {
    setChosenView(next);
    storeView(next);
  }

  // Ponto do modal (some se for excluído enquanto aberto).
  const openPointData = openId
    ? points.find((p) => p.id === openId) ?? null
    : null;

  // Reflete a vista, os filtros e o modal aberto na URL (?view=lista&
  // status=…&ponto=<id>): dá para recarregar ou mandar o link. Kanban é o
  // padrão, então não vai para a URL.
  const urlPointId = openPointData?.id ?? null;
  useEffect(() => {
    replaceUrlParams({
      view: view === "lista" ? "lista" : null,
      ...pointFiltersToParams(filters),
      ponto: urlPointId,
    });
  }, [view, filters, urlPointId]);

  const { pct, done, total, excluded } = calcProgress(points);
  // Coluna "Não se aplica": recolhida por padrão (só contagem + alvo de
  // soltura); expande com um clique.
  const [naExpanded, setNaExpanded] = useState(false);

  // Ordem canônica (página → display_order): base para numeração estável e
  // para a ordem dos cards dentro de cada coluna.
  const ordered = [...points].sort(
    (a, b) =>
      catOrder(a.category) - catOrder(b.category) ||
      a.displayOrder - b.displayOrder
  );
  // Numeração estável: não muda quando o card troca de coluna/status.
  const numberOf = new Map(ordered.map((p, i) => [p.id, i + 1]));

  // Categorias presentes, na ordem canônica — viram os chips de filtro.
  const categories = CATEGORIES.filter((cat) =>
    ordered.some((p) => p.category === cat)
  );

  // A coluna "Checklist FG" só existe se o projeto tiver checklist padrão —
  // projetos antigos e o ator externo (que só enxerga pontos externos) não a veem.
  const hasChecklist = ordered.some((p) => p.isDefault);
  const boardColumns = BOARD_COLUMN_ORDER.filter(
    (c) => c !== CHECKLIST_COLUMN || hasChecklist
  );

  // Busca ativa → pesquisa em todas as páginas (ignora o chip). Os demais
  // filtros (status, responsável, prioridade, dispositivo, fora do Figma)
  // valem sempre e se combinam.
  const normalizedQuery = query.trim().toLowerCase();
  const visiblePoints = ordered.filter(
    (p) =>
      (!normalizedQuery ||
        `${p.category} ${p.title} ${p.subtitle ?? ""}`
          .toLowerCase()
          .includes(normalizedQuery)) &&
      matchesPointFilters(p, filters, { ignoreCategory: !!normalizedQuery })
  );

  // "Fora do escopo" (FG-only): pedidos avulsos fora do layout aprovado, no
  // projeto inteiro (não no recorte filtrado) — base para orçar horas extras.
  const outOfScopeCount = isFG ? points.filter(isOutOfScope).length : 0;

  // Progresso do checklist padrão dentro do recorte visível (acompanha o filtro).
  const checklist = calcProgress(visiblePoints.filter((p) => p.isDefault));

  // Cards de cada coluna do Kanban (a contagem também define a largura).
  const columnCards = boardColumns.map((column) => ({
    column,
    cards: visiblePoints.filter((p) => boardColumnOf(p) === column),
  }));

  // Larguras das colunas — as mesmas na faixa de cabeçalhos e no board.
  const boardTemplate = boardGridTemplate(
    columnCards.map((c) => ({
      count: c.cards.length,
      collapsed: c.column === "nao_se_aplica" && !naExpanded,
    }))
  );

  /** Classes de estado de uma coluna (iguais no cabeçalho e no corpo). */
  function columnClass(column: BoardColumn, base: string) {
    const isOver = dragOverColumn === column && draggingId !== null;
    // Durante o arraste, sinaliza as colunas que recusam este card.
    const isBlocked = draggingId !== null && !columnAcceptsDrag(column);
    return [
      base,
      column === CHECKLIST_COLUMN ? styles.columnChecklist : "",
      column === "nao_se_aplica" && !naExpanded ? styles.columnCollapsed : "",
      isOver ? styles.columnOver : "",
      isBlocked ? styles.columnBlocked : "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  function canEditPoint(point: ProjectPointWithActor) {
    // FG age em tudo; externo só nos pontos que ele mesmo criou.
    return viewerType === "fg"
      ? true
      : point.createdByIsExternal && point.createdBy === currentShareId;
  }

  function changeStatus(pointId: string, status: PointStatus) {
    setError(null);
    // Regra de fluxo também no cliente (o servidor reconfere): ponto avulso
    // só vai para Feito a partir de Aguardando validação; checklist, direto.
    const current = points.find((p) => p.id === pointId);
    if (current && !canSetStatus(current, status)) {
      setError(FEITO_REQUIRES_VALIDATION_MESSAGE);
      return;
    }
    startTransition(async () => {
      applyOptimistic({ type: "status", id: pointId, status });
      setPendingId(pointId);
      try {
        const res = await updatePointStatus(projectId, pointId, status);
        if ("error" in res) setError(res.error); // otimista reverte sozinho
      } catch {
        setError("Não foi possível salvar. Tente novamente.");
      } finally {
        setPendingId(null);
      }
    });
  }

  // De/para com o Figma: marcação interna, só FG altera.
  function changeInFigma(pointId: string, inFigma: boolean) {
    setError(null);
    startTransition(async () => {
      applyOptimistic({ type: "figma", id: pointId, inFigma });
      try {
        await setPointInFigma(projectId, pointId, inFigma);
      } catch {
        setError("Não foi possível salvar. Tente novamente.");
      }
    });
  }

  /** Prioridade/dispositivo (FG ou dono externo), otimista. */
  function changeTriage(
    pointId: string,
    input: { priority?: string | null; device?: string | null }
  ) {
    setError(null);
    startTransition(async () => {
      applyOptimistic({
        type: "triage",
        id: pointId,
        patch: input as Partial<Pick<ProjectPointWithActor, "priority" | "device">>,
      });
      try {
        const res = await updatePointFieldsAction(projectId, pointId, input);
        if ("error" in res) setError(res.error);
      } catch {
        setError("Não foi possível salvar. Tente novamente.");
      }
    });
  }

  /** Responsável pela correção (só FG), otimista; o servidor avisa no Slack. */
  function changeAssignee(pointId: string, email: string | null) {
    setError(null);
    const user = users.find((u) => u.email === email) ?? null;
    startTransition(async () => {
      applyOptimistic({
        type: "triage",
        id: pointId,
        patch: {
          assigneeEmail: email,
          assigneeName: user?.name ?? null,
          assigneeAvatarUrl: null,
        },
      });
      try {
        const res = await setPointAssigneeAction(projectId, pointId, email ?? "");
        if ("error" in res) setError(res.error);
      } catch {
        setError("Não foi possível salvar. Tente novamente.");
      }
    });
  }

  /**
   * Reabre um ponto entregue (validação reprovou): volta para Iniciado e o
   * contador sobe na hora; o servidor grava o histórico e avisa quem corrige.
   */
  function reopenPoint(pointId: string, reason: string) {
    setError(null);
    const current = points.find((p) => p.id === pointId);
    startTransition(async () => {
      applyOptimistic({ type: "status", id: pointId, status: "iniciado" });
      applyOptimistic({
        type: "triage",
        id: pointId,
        patch: { reopenCount: (current?.reopenCount ?? 0) + 1 },
      });
      setPendingId(pointId);
      try {
        const res = await reopenPointAction(projectId, pointId, reason);
        if ("error" in res) setError(res.error);
      } catch {
        setError("Não foi possível reabrir. Tente novamente.");
      } finally {
        setPendingId(null);
      }
    });
  }

  /**
   * Salva página/título/descrição. Chamado dentro da transição do modal: o
   * otimista vale até a resposta e reverte sozinho se o servidor recusar.
   */
  async function saveDetails(
    point: ProjectPointWithActor,
    input: PointDetailsInput
  ): Promise<PointDetailsState> {
    const parsed = parsePointDetails(input, point.category);
    if (!parsed.ok) return { error: parsed.error };
    applyOptimistic({ type: "details", id: point.id, details: parsed.value });
    return updatePointDetailsAction(projectId, point.id, input);
  }

  function removePoint(pointId: string) {
    setError(null);
    startTransition(async () => {
      applyOptimistic({ type: "delete", id: pointId });
      try {
        await deletePoint(projectId, pointId);
      } catch {
        setError("Não foi possível excluir. Tente novamente.");
      }
    });
  }

  // ── Print do ponto (card, drop no card, Ctrl+V no detalhe) ───────────
  function markUploading(pointId: string, on: boolean) {
    setUploadingIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(pointId);
      else next.delete(pointId);
      return next;
    });
  }

  /**
   * Anexa/troca o print: valida (lib/image.ts), mostra o preview na hora
   * (otimista), envia por /api/upload e grava com `setPointImage` — que
   * apaga o blob anterior. Erro reverte para a mídia de antes.
   */
  function changeImage(pointId: string, file: File) {
    const check = validateImageFile({ type: file.type, size: file.size });
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    const preview = URL.createObjectURL(file);
    markUploading(pointId, true);
    startTransition(async () => {
      applyOptimistic({ type: "image", id: pointId, url: preview });
      try {
        const url = await uploadImageFile(projectId, file, pointId);
        await setPointImage(projectId, pointId, url);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Falha ao enviar a imagem.");
      } finally {
        markUploading(pointId, false);
        URL.revokeObjectURL(preview);
      }
    });
  }

  function removeImage(pointId: string) {
    setError(null);
    startTransition(async () => {
      applyOptimistic({ type: "image", id: pointId, url: null });
      try {
        await setPointImage(projectId, pointId, null);
      } catch {
        setError("Falha ao remover a imagem.");
      }
    });
  }

  // ── Drag & drop: mover card entre colunas = mudar status ─────────────
  const draggingPoint = draggingId
    ? points.find((p) => p.id === draggingId) ?? null
    : null;

  /**
   * A coluna aceita o card em arraste? Aceita a coluna de origem (drop = no-op)
   * e qualquer destino permitido por `statusForDrop` — que barra o checklist
   * de sair para "pendente"/"iniciado" e os pontos avulsos de entrar nele.
   */
  function columnAcceptsDrag(column: BoardColumn) {
    if (!draggingPoint) return false;
    return (
      boardColumnOf(draggingPoint) === column ||
      statusForDrop(draggingPoint, column) !== null
    );
  }

  function onCardDragStart(pointId: string) {
    setDraggingId(pointId);
  }
  function onCardDragEnd() {
    setDraggingId(null);
    setDragOverColumn(null);
  }
  function onColumnDragOver(e: DragEvent, column: BoardColumn) {
    if (!draggingId) return; // só reage a arraste de card
    // Coluna proibida: sem preventDefault o browser já mostra "não permitido".
    if (!columnAcceptsDrag(column)) {
      if (dragOverColumn !== null) setDragOverColumn(null); // solta o destaque
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverColumn !== column) setDragOverColumn(column);
  }
  function onColumnDrop(e: DragEvent, column: BoardColumn) {
    e.preventDefault();
    const point = draggingPoint;
    setDraggingId(null);
    setDragOverColumn(null);
    if (!point || !canEditPoint(point)) return;
    // null = movimento proibido ou sem efeito (mesma coluna).
    const next = statusForDrop(point, column);
    if (next) changeStatus(point.id, next);
  }

  return (
    <>
      <header className={styles.head}>
        <div className={styles.headRow}>
          <div className={styles.stats}>
            <span className={styles.bigPct}>{pct}%</span>
            <span className={styles.count}>
              {done} de {total} pontos auditados
              {excluded > 0 && (
                <span
                  className={styles.countExcluded}
                  title="“Não se aplica” não entra no progresso"
                >
                  {" "}
                  · {excludedCountLabel(excluded)}
                </span>
              )}
            </span>
            <div className={styles.barTrack}>
              <ProgressBar value={pct} size="lg" />
            </div>
          </div>

          {isFG && (
            // Resumo para orçar horas extras: pedidos avulsos fora do layout
            // aprovado (checklist padrão não entra). Clique aplica o filtro.
            <button
              type="button"
              className={styles.scope}
              aria-pressed={filters.outOfScope}
              onClick={() =>
                setFilters((f) => ({ ...f, outOfScope: !f.outOfScope }))
              }
              title="Pontos avulsos não previstos no Figma inicial — clique para filtrar"
            >
              <span className={styles.scopeCount}>{outOfScopeCount}</span>
              <span className={styles.scopeText}>
                {outOfScopeCount === 1
                  ? "pedido fora do layout aprovado"
                  : "pedidos fora do layout aprovado"}
              </span>
            </button>
          )}

          <div className={styles.searchWrap}>
            <svg
              className={styles.searchIcon}
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden
            >
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
              <path
                d="M21 21l-4.35-4.35"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Pesquisar por página ou texto do ponto…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Pesquisar pontos"
            />
            {query && (
              <button
                type="button"
                className={styles.searchClear}
                onClick={() => setQuery("")}
                aria-label="Limpar pesquisa"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {normalizedQuery && (
          <p className={styles.searchInfo}>
            {visiblePoints.length}{" "}
            {visiblePoints.length === 1
              ? "ponto encontrado"
              : "pontos encontrados"}{" "}
            para “{query.trim()}”
          </p>
        )}
      </header>

      <div className={styles.controls}>
        <div
          className={`${styles.chips} ${
            normalizedQuery ? styles.chipsDisabled : ""
          }`}
          role="tablist"
          aria-label="Filtrar por página"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === "todos"}
            disabled={!!normalizedQuery}
            className={`${styles.chip} ${
              activeCategory === "todos" ? styles.chipActive : ""
            }`}
            onClick={() => setActiveCategory("todos")}
          >
            Todos
            <span className={styles.chipCount}>{ordered.length}</span>
          </button>
          {categories.map((cat) => {
            const catTotal = ordered.filter((p) => p.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={cat === activeCategory}
                disabled={!!normalizedQuery}
                className={`${styles.chip} ${
                  cat === activeCategory ? styles.chipActive : ""
                }`}
                onClick={() => setActiveCategory(cat)}
              >
                {cat}
                <span className={styles.chipCount}>{catTotal}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.viewToggle} role="group" aria-label="Modo de visualização">
          <button
            type="button"
            className={`${styles.viewBtn} ${
              view === "kanban" ? styles.viewBtnActive : ""
            }`}
            aria-pressed={view === "kanban"}
            onClick={() => changeView("kanban")}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
              <rect x="3" y="3" width="7" height="18" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <rect x="14" y="3" width="7" height="11" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            </svg>
            Kanban
          </button>
          <button
            type="button"
            className={`${styles.viewBtn} ${
              view === "lista" ? styles.viewBtnActive : ""
            }`}
            aria-pressed={view === "lista"}
            onClick={() => changeView("lista")}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Lista
          </button>
        </div>
      </div>

      <PointFiltersBar
        filters={filters}
        onChange={setFilters}
        isFG={isFG}
        users={users}
      />

      {visiblePoints.length === 0 ? (
        <div className={styles.emptyAll}>
          {normalizedQuery || activeFilterCount(filters) > 0
            ? "Nenhum ponto encontrado com os filtros atuais."
            : "Nenhum ponto de QA nesta página ainda."}
        </div>
      ) : view === "kanban" ? (
        <div
          className={styles.board}
          // Colunas vazias ficam compactas; "Não se aplica" recolhida é estreita.
          style={{ gridTemplateColumns: boardTemplate }}
          // Arquivo solto fora de um card: cancela (senão o navegador abriria
          // a imagem no lugar da página). Cards tratam o próprio drop.
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "none";
          }}
          onDrop={(e) => {
            if (e.dataTransfer.types.includes("Files")) e.preventDefault();
          }}
        >
          {columnCards.map(({ column, cards }) => {
            const meta = boardColumnMeta(column);
            const isChecklist = column === CHECKLIST_COLUMN;
            const isNa = column === "nao_se_aplica";
            const collapsed = isNa && !naExpanded;
            // Piso da coluna (a trilha é `min-content`: o cabeçalho manda).
            const columnStyle = {
              minWidth: columnMinWidth({ count: cards.length, collapsed }),
            };
            const head = (
              <div className={styles.columnTop}>
                <div className={styles.columnHead}>
                  <span className={styles.columnDot} style={{ background: meta.color }} />
                  <span className={styles.columnLabel}>{meta.label}</span>
                  <span className={styles.columnCount}>{cards.length}</span>
                  {isNa && !collapsed && (
                    <button
                      type="button"
                      className={styles.collapseLink}
                      onClick={() => setNaExpanded(false)}
                    >
                      Recolher
                    </button>
                  )}
                </div>
                {isChecklist && (
                  <div className={styles.checklistProgress}>
                    <span className={styles.checklistCount}>
                      {checklist.done} de {checklist.total} auditados
                    </span>
                    <ProgressBar value={checklist.pct} />
                  </div>
                )}
              </div>
            );
            if (collapsed) {
              // Recolhida: só a contagem, mas segue aceitando cards soltos.
              return (
                <section
                  key={column}
                  className={columnClass(column, styles.column)}
                  style={columnStyle}
                  onDragOver={(e) => onColumnDragOver(e, column)}
                  onDrop={(e) => onColumnDrop(e, column)}
                  aria-label={`${meta.label}: ${cards.length} pontos (recolhida)`}
                >
                  {head}
                  <button
                    type="button"
                    className={styles.collapseBtn}
                    onClick={() => setNaExpanded(true)}
                    disabled={cards.length === 0}
                  >
                    {draggingId ? "Solte aqui" : cards.length > 0 ? "Mostrar" : "Vazia"}
                  </button>
                </section>
              );
            }
            return (
              <section
                key={column}
                className={columnClass(column, styles.column)}
                style={columnStyle}
                onDragOver={(e) => onColumnDragOver(e, column)}
                onDrop={(e) => onColumnDrop(e, column)}
                aria-label={meta.label}
              >
                {head}
                {/* Cada coluna rola os próprios cards (altura fixa do board). */}
                <div className={styles.columnBody}>
                  {cards.map((point) => {
                    const editable = canEditPoint(point);
                    return (
                      <PointCard
                        key={point.id}
                        point={point}
                        number={numberOf.get(point.id) ?? 0}
                        pending={pendingId === point.id}
                        viewerType={viewerType}
                        isOwnPoint={editable}
                        canDrag={editable}
                        dragging={draggingId === point.id}
                        onDragStart={() => onCardDragStart(point.id)}
                        onDragEnd={onCardDragEnd}
                        onOpen={() => openPoint(point.id)}
                        onEdit={() => openPoint(point.id, true)}
                        onStatusChange={(s) => changeStatus(point.id, s)}
                        onInFigmaChange={
                          isFG ? (v) => changeInFigma(point.id, v) : undefined
                        }
                        onDelete={() => removePoint(point.id)}
                        imageBusy={uploadingIds.has(point.id)}
                        onImageFile={
                          editable ? (f) => changeImage(point.id, f) : undefined
                        }
                        onImageRemove={
                          editable ? () => removeImage(point.id) : undefined
                        }
                      />
                    );
                  })}
                  {cards.length === 0 && (
                    <div className={styles.columnEmpty}>
                      {isChecklist
                        ? checklist.total > 0
                          ? "Checklist concluído 🎉"
                          : "Sem pontos"
                        : draggingId
                          ? "Solte aqui"
                          : "Sem pontos"}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className={`${styles.listWrap} ${isFG ? styles.listWithFigma : ""}`}>
          <div className={styles.listHead}>
            <span>#</span>
            <span>Ponto</span>
            <span>Página</span>
            {isFG && <span title="Previsto no Figma inicial">Figma</span>}
            <span>Status</span>
            {isFG && <span title="Responsável pela correção">Correção</span>}
            <span>Atualização</span>
            <span />
          </div>
          {visiblePoints.map((point) => {
            const editable = canEditPoint(point);
            const meta = POINT_STATUS_META[point.status];
            const audit = pointAuditLine(point);
            return (
              <div
                key={point.id}
                className={styles.listRow}
                // Atalho de mouse: clicar na linha (fora dos controles) abre
                // o detalhe, como no Kanban. O controle acessível é o título.
                onClick={(e: MouseEvent<HTMLDivElement>) => {
                  if (shouldOpenFromClick(e.target, e.currentTarget)) {
                    openPoint(point.id);
                  }
                }}
              >
                <span className={styles.listNum}>
                  {String(numberOf.get(point.id) ?? 0).padStart(2, "0")}
                </span>
                <div className={styles.listPoint}>
                  <span className={styles.listTitle}>
                    {point.isDefault && (
                      <span className={styles.listChecklistTag}>Checklist FG</span>
                    )}
                    {(point.priority || point.device || point.reopenCount > 0) && (
                      <span className={styles.listTriage}>
                        <PriorityBadge value={point.priority} />
                        <DeviceBadge value={point.device} />
                        <ReopenBadge count={point.reopenCount} status={point.status} />
                      </span>
                    )}
                    <button
                      type="button"
                      className={styles.listTitleBtn}
                      onClick={() => openPoint(point.id)}
                      aria-haspopup="dialog"
                    >
                      {point.title}
                    </button>
                    {point.commentCount > 0 && (
                      <span className={styles.listComments}>
                        <CommentCount count={point.commentCount} />
                      </span>
                    )}
                  </span>
                  {point.subtitle && (
                    <span className={styles.listDesc}>
                      <LinkifiedText text={point.subtitle} />
                    </span>
                  )}
                </div>
                <span className={styles.listCategory} title={point.category}>
                  {point.category}
                </span>
                {isFG && (
                  <span>
                    <FigmaCheckbox
                      checked={point.inFigma}
                      onChange={(v) => changeInFigma(point.id, v)}
                    />
                  </span>
                )}
                <span>
                  {editable ? (
                    <StatusDropdown
                      value={point.status}
                      isDefault={point.isDefault}
                      pending={pendingId === point.id}
                      onChange={(s) => changeStatus(point.id, s)}
                    />
                  ) : (
                    <Pill label={meta.label} color={meta.color} weak={meta.weak} />
                  )}
                </span>
                {isFG && (
                  <span className={styles.listAssignee}>
                    {point.assigneeName ? (
                      <AssigneeBadge
                        name={point.assigneeName}
                        avatarUrl={point.assigneeAvatarUrl}
                      />
                    ) : (
                      "—"
                    )}
                  </span>
                )}
                {audit ? (
                  <span
                    className={styles.listWhen}
                    title={`${audit.verb} ${audit.name} · ${formatDateTime(audit.at)}`}
                  >
                    <span className={styles.listWhenName}>{audit.name}</span>
                    <span>
                      {audit.verb === "Criado por" ? "Criado" : "Atualizado"} ·{" "}
                      {formatDateTime(audit.at)}
                    </span>
                  </span>
                ) : (
                  <span className={styles.listWhen}>—</span>
                )}
                <span className={styles.listActions}>
                  {editable && (
                    <button
                      type="button"
                      className={styles.listEdit}
                      onClick={() => openPoint(point.id, true)}
                      aria-label="Editar ponto"
                      title="Editar ponto"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
                        <path
                          d="M4 20h4L19 9a2.83 2.83 0 00-4-4L4 16v4zM13.5 6.5l4 4"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  )}
                  {editable && (
                    <button
                      type="button"
                      className={styles.listDel}
                      onClick={() => removePoint(point.id)}
                      aria-label="Excluir ponto"
                      title="Excluir ponto"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
                        <path
                          d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m2 0v12a1 1 0 01-1 1H8a1 1 0 01-1-1V7"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {(() => {
        const open = openPointData;
        if (!open) return null;
        return (
          <PointDetailModal
            key={open.id}
            point={open}
            number={numberOf.get(open.id) ?? 0}
            pending={pendingId === open.id}
            viewerType={viewerType}
            viewer={viewer}
            editable={canEditPoint(open)}
            initialEditing={openEditing}
            onSaveDetails={(input) => saveDetails(open, input)}
            onStatusChange={(s) => changeStatus(open.id, s)}
            onInFigmaChange={
              isFG ? (v) => changeInFigma(open.id, v) : undefined
            }
            imageBusy={uploadingIds.has(open.id)}
            onImageFile={
              canEditPoint(open) ? (f) => changeImage(open.id, f) : undefined
            }
            onTriageChange={(input) => changeTriage(open.id, input)}
            users={users}
            onAssigneeChange={
              isFG ? (email) => changeAssignee(open.id, email) : undefined
            }
            onReopen={(reason) => reopenPoint(open.id, reason)}
            onClose={() => setOpenId(null)}
          />
        );
      })()}

      {error && <Toast message={error} onDismiss={() => setError(null)} />}
    </>
  );
}
