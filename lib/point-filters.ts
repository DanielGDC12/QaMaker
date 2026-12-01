/**
 * Filtros da página do projeto (além da busca): página (chip), status,
 * responsável pela correção, prioridade, dispositivo e "Fora do Figma".
 * Combinam entre si (E) e vivem na URL. Responsável e "Fora do Figma" são
 * FG-only: para o ator externo são sempre ignorados, mesmo vindos na URL.
 */
import { EXCLUDED_STATUSES, POINT_STATUSES, type PointStatus } from "@/lib/constants";
import { isDevice, isPriority, type Device, type Priority } from "@/lib/point-fields";

/** Sentinela "sem valor" nos filtros de responsável e prioridade. */
export const NONE = "nenhum" as const;

export interface PointFilters {
  /** Página de QA (chip). null = todas. */
  category: string | null;
  status: PointStatus | null;
  /** E-mail do responsável pela correção, ou NONE (sem responsável). FG-only. */
  assignee: string | null;
  priority: Priority | typeof NONE | null;
  device: Device | null;
  /** Só pedidos fora do layout aprovado (`isOutOfScope`). FG-only. */
  outOfScope: boolean;
}

export const EMPTY_FILTERS: PointFilters = {
  category: null,
  status: null,
  assignee: null,
  priority: null,
  device: null,
  outOfScope: false,
};

/** Nome de cada filtro na URL. */
export const FILTER_PARAMS = {
  category: "pagina",
  status: "status",
  assignee: "resp",
  priority: "prioridade",
  device: "dispositivo",
  outOfScope: "escopo",
} as const;

type Query =
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

function first(query: Query, key: string): string | null {
  const raw = query instanceof URLSearchParams ? query.get(key) : query[key];
  const v = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  return v ? v : null;
}

/** Lê os filtros da URL, descartando valores inválidos e os FG-only do externo. */
export function parsePointFilters(
  query: Query,
  viewer: "fg" | "external"
): PointFilters {
  const isFG = viewer === "fg";
  const category = first(query, FILTER_PARAMS.category);
  const status = first(query, FILTER_PARAMS.status);
  const assignee = first(query, FILTER_PARAMS.assignee);
  const priority = first(query, FILTER_PARAMS.priority);
  const device = first(query, FILTER_PARAMS.device);
  return {
    category: category && category.length <= 80 ? category : null,
    status: POINT_STATUSES.includes(status as PointStatus)
      ? (status as PointStatus)
      : null,
    assignee: isFG && assignee && assignee.length <= 320 ? assignee : null,
    priority: priority === NONE || isPriority(priority) ? priority : null,
    device: isDevice(device) ? device : null,
    outOfScope: isFG && first(query, FILTER_PARAMS.outOfScope) === "fora",
  };
}

/** Filtros → parâmetros da URL (null remove o parâmetro). */
export function pointFiltersToParams(
  f: PointFilters
): Record<string, string | null> {
  return {
    [FILTER_PARAMS.category]: f.category,
    [FILTER_PARAMS.status]: f.status,
    [FILTER_PARAMS.assignee]: f.assignee,
    [FILTER_PARAMS.priority]: f.priority,
    [FILTER_PARAMS.device]: f.device,
    [FILTER_PARAMS.outOfScope]: f.outOfScope ? "fora" : null,
  };
}

/**
 * "Fora do escopo" = pedido novo, fora do layout aprovado: ponto avulso
 * (não é do checklist padrão), não previsto no Figma inicial e que se aplica
 * à loja ("Não se aplica" não vai ser feito, logo não entra no orçamento).
 * Mesma regra no contador do topo e no filtro "Fora do Figma".
 */
export function isOutOfScope(p: {
  isDefault: boolean;
  inFigma: boolean;
  status: PointStatus;
}): boolean {
  return !p.isDefault && !p.inFigma && !EXCLUDED_STATUSES.includes(p.status);
}

export interface FilterablePoint {
  category: string;
  status: PointStatus;
  assigneeEmail: string | null;
  priority: string | null;
  device: string | null;
  isDefault: boolean;
  inFigma: boolean;
}

/**
 * O ponto passa nos filtros? `ignoreCategory`: com busca ativa o chip de
 * página não vale (a busca procura em todas as páginas) — os demais sim.
 * Dispositivo: "Mobile"/"Desktop" incluem os pontos de "Desktop e mobile"
 * (também afetam aquele dispositivo); "Desktop e mobile" pega só eles.
 */
export function matchesPointFilters(
  p: FilterablePoint,
  f: PointFilters,
  opts: { ignoreCategory?: boolean } = {}
): boolean {
  if (f.category && !opts.ignoreCategory && p.category !== f.category) return false;
  if (f.status && p.status !== f.status) return false;
  if (f.assignee) {
    if (f.assignee === NONE ? p.assigneeEmail !== null : p.assigneeEmail !== f.assignee)
      return false;
  }
  if (f.priority) {
    if (f.priority === NONE ? p.priority !== null : p.priority !== f.priority) return false;
  }
  if (f.device) {
    const ok =
      f.device === "ambos"
        ? p.device === "ambos"
        : p.device === f.device || p.device === "ambos";
    if (!ok) return false;
  }
  if (f.outOfScope && !isOutOfScope(p)) return false;
  return true;
}

/** Quantos filtros (fora o chip de página) estão ativos — para "Limpar". */
export function activeFilterCount(f: PointFilters): number {
  return [f.status, f.assignee, f.priority, f.device].filter(Boolean).length +
    (f.outOfScope ? 1 : 0);
}
