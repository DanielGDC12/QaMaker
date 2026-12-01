/**
 * Relatório de QA (página /projetos/[id]/relatorio e link público /r/[token]).
 * Funções puras: opções, ordem/numeração (iguais às do board), totais e a
 * versão pública (sem dados internos da FG).
 */
import {
  BOARD_COLUMN_ORDER,
  CATEGORIES,
  CHECKLIST_COLUMN,
  CLOSED_STATUSES,
  calcProgress,
  type PointStatus,
} from "@/lib/constants";
import { isOutOfScope } from "@/lib/point-filters";

export interface ReportOptions {
  /** Esconde os itens do Checklist FG (fica só o que foi reportado à mão). */
  hideChecklist: boolean;
  /** Pedidos fora do layout aprovado numa seção própria (base de horas extras). */
  separateOutOfScope: boolean;
}

export const DEFAULT_REPORT_OPTIONS: ReportOptions = {
  hideChecklist: false,
  separateOutOfScope: false,
};

type Query = URLSearchParams | Record<string, string | string[] | undefined>;

function flag(query: Query, key: string): boolean {
  const raw = query instanceof URLSearchParams ? query.get(key) : query[key];
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === "1" || v === "sim";
}

/** Opções vindas da URL (?ocultarChecklist=1 / ?escopo=1). */
export function parseReportQuery(query: Query): ReportOptions {
  return {
    hideChecklist: flag(query, "ocultarChecklist"),
    separateOutOfScope: flag(query, "escopo"),
  };
}

export function reportOptionsToQuery(o: ReportOptions): string {
  const p = new URLSearchParams();
  if (o.hideChecklist) p.set("ocultarChecklist", "1");
  if (o.separateOutOfScope) p.set("escopo", "1");
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Opções gravadas no link público (jsonb) — tolerante a lixo. */
export function parseStoredReportOptions(raw: unknown): ReportOptions {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    hideChecklist: o.hideChecklist === true,
    separateOutOfScope: o.separateOutOfScope === true,
  };
}

export interface ReportComment {
  id: string;
  body: string;
  createdAt: Date | string;
  authorName: string;
}

export interface ReportPointInput {
  id: string;
  category: string;
  title: string;
  subtitle: string | null;
  status: PointStatus;
  displayOrder: number;
  errorImageUrl: string | null;
  isDefault: boolean;
  inFigma: boolean;
  priority: string | null;
  device: string | null;
  reopenCount: number;
  createdByIsExternal: boolean;
  assigneeName: string | null;
}

export interface ReportPoint extends ReportPointInput {
  /** Mesmo nº do board (ordem canônica do projeto inteiro). */
  number: number;
  comments: ReportComment[];
}

export interface ReportGroup {
  category: string;
  points: ReportPoint[];
}

export interface ReportData {
  progress: ReturnType<typeof calcProgress>;
  /** Pontos no relatório (após ocultar o checklist, se pedido). */
  count: number;
  statusTotals: { status: PointStatus; count: number }[];
  categoryTotals: { category: string; total: number; open: number }[];
  /** Pontos agrupados por página (sem os "fora do escopo" se separados). */
  groups: ReportGroup[];
  /** Seção própria "Fora do escopo" (vazia se a opção estiver desligada). */
  outOfScope: ReportGroup[];
}

const catOrder = (cat: string) => {
  const i = CATEGORIES.indexOf(cat as (typeof CATEGORIES)[number]);
  return i === -1 ? CATEGORIES.length : i;
};

function groupByCategory(points: ReportPoint[]): ReportGroup[] {
  const groups: ReportGroup[] = [];
  for (const p of points) {
    const last = groups[groups.length - 1];
    if (last && last.category === p.category) last.points.push(p);
    else groups.push({ category: p.category, points: [p] });
  }
  return groups;
}

/**
 * Monta o relatório. Numeração e ordem seguem o board (página → ordem); os
 * totais e o % consideram só os pontos incluídos no relatório.
 * `audience: "public"` remove dados internos da FG (responsável pela
 * correção, selo "Qa Cliente", contador de reaberturas); a marcação de
 * Figma só aparece de forma
 * agregada, na seção "Fora do escopo", quando quem gerou o link escolheu.
 */
export function buildReport(
  points: readonly ReportPointInput[],
  commentsByPoint: ReadonlyMap<string, ReportComment[]>,
  options: ReportOptions,
  audience: "fg" | "public"
): ReportData {
  const ordered = [...points].sort(
    (a, b) => catOrder(a.category) - catOrder(b.category) || a.displayOrder - b.displayOrder
  );
  const numbered: ReportPoint[] = ordered.map((p, i) => ({
    ...p,
    ...(audience === "public"
      ? { assigneeName: null, createdByIsExternal: false, reopenCount: 0 }
      : {}),
    number: i + 1,
    comments: commentsByPoint.get(p.id) ?? [],
  }));
  const included = options.hideChecklist ? numbered.filter((p) => !p.isDefault) : numbered;

  const statusOrder = BOARD_COLUMN_ORDER.filter(
    (c): c is PointStatus => c !== CHECKLIST_COLUMN
  );
  const statusTotals = statusOrder.map((status) => ({
    status,
    count: included.filter((p) => p.status === status).length,
  }));

  const categories = [...new Set(included.map((p) => p.category))];
  const categoryTotals = categories.map((category) => {
    const inCat = included.filter((p) => p.category === category);
    return {
      category,
      total: inCat.length,
      open: inCat.filter((p) => !CLOSED_STATUSES.includes(p.status)).length,
    };
  });

  const separate = options.separateOutOfScope;
  const main = separate ? included.filter((p) => !isOutOfScope(p)) : included;
  const out = separate ? included.filter((p) => isOutOfScope(p)) : [];

  return {
    progress: calcProgress(included),
    count: included.length,
    statusTotals,
    categoryTotals,
    groups: groupByCategory(main),
    outOfScope: groupByCategory(out),
  };
}
