/**
 * Domínio do QA Maker — status de pontos, categorias e status derivado de projeto.
 * Fonte única de verdade para labels (PT-BR) e cores usadas na UI.
 */

/* ── Status de um ponto de QA ─────────────────────────────── */
// A ordem aqui é a do enum no Postgres (novos valores entram no fim — a
// migração só faz ADD VALUE). A ordem de exibição é SELECTABLE_STATUSES /
// BOARD_COLUMN_ORDER.
export const POINT_STATUSES = [
  "pendente",
  "feito",
  "iniciado",
  "nao_possivel",
  "aguardando_validacao",
  "nao_se_aplica",
] as const;

export type PointStatus = (typeof POINT_STATUSES)[number];

/** Status que contam como "auditado" (numerador do progresso). */
export const DONE_STATUSES: readonly PointStatus[] = ["feito", "nao_possivel"];

/**
 * Status que saem do progresso (nem numerador nem denominador): o item não
 * vale para esta loja (ex.: Login Google, reCAPTCHA, 301 sem migração).
 * Diferente de "Não possível", que vale mas não pôde ser feito — e conta.
 */
export const EXCLUDED_STATUSES: readonly PointStatus[] = ["nao_se_aplica"];

/**
 * Status "resolvidos": o ponto do checklist padrão sai da coluna Checklist
 * FG. Concluídos (DONE) + os que não se aplicam.
 */
export const CLOSED_STATUSES: readonly PointStatus[] = [
  ...DONE_STATUSES,
  ...EXCLUDED_STATUSES,
];

export const POINT_STATUS_META: Record<
  PointStatus,
  { label: string; color: string; weak: string }
> = {
  pendente: { label: "Pendente", color: "var(--faint)", weak: "var(--bordo-weak)" },
  feito: { label: "Feito", color: "var(--status-feito)", weak: "var(--green-weak)" },
  iniciado: { label: "Iniciado", color: "var(--status-iniciado)", weak: "var(--pink-weak)" },
  aguardando_validacao: {
    label: "Aguardando validação",
    color: "var(--status-aguardando)",
    weak: "var(--amber-weak)",
  },
  nao_possivel: {
    label: "Não possível",
    color: "var(--status-nao-possivel)",
    weak: "var(--grey-weak)",
  },
  nao_se_aplica: {
    label: "Não se aplica",
    color: "var(--status-nao-se-aplica)",
    weak: "var(--grey-weak)",
  },
};

/**
 * Opções do dropdown, na ordem do fluxo (não inclui "pendente", que é o
 * estado inicial). Fluxo: Pendente → Iniciado (dev) → Aguardando validação →
 * Feito (atendimento valida). "Não possível" e "Não se aplica" valem a
 * qualquer momento.
 */
export const SELECTABLE_STATUSES: readonly PointStatus[] = [
  "iniciado",
  "aguardando_validacao",
  "feito",
  "nao_possivel",
  "nao_se_aplica",
];

/* ── Reabertura ───────────────────────────────────────────────
   Um ponto entregue ("Aguardando validação" ou "Feito") que volta para
   "Iniciado"/"Pendente" foi reprovado: conta como reabertura (contador no
   card, evento no histórico, aviso ao responsável) — pelo botão "Reabrir"
   ou pelo dropdown/arraste, para o contador não ser contornado. */

/** Status de entrega: de onde se pode reabrir. */
export const DELIVERED_STATUSES: readonly PointStatus[] = [
  "aguardando_validacao",
  "feito",
];

export function canReopen(status: PointStatus): boolean {
  return DELIVERED_STATUSES.includes(status);
}

/** A transição `from → to` é uma reabertura? */
export function isReopening(from: PointStatus, to: PointStatus): boolean {
  return canReopen(from) && (to === "iniciado" || to === "pendente");
}

/** O mínimo de um ponto para decidir transição, coluna e movimento. */
export interface BoardPoint {
  status: PointStatus;
  /** Item do Checklist FG (cópia do template) — ver `project_points.is_default`. */
  isDefault: boolean;
}

/**
 * Regra de fluxo (vale no arraste, no dropdown e no servidor): ponto avulso
 * (correção do dev) só vai para "Feito" a partir de "Aguardando validação" —
 * o atendimento valida o que o dev entregou. Item do Checklist FG
 * (`isDefault`) é verificação do próprio auditor e pode ir direto para
 * "Feito". Qualquer outra transição é livre (inclusive voltar etapas e ir
 * para "Não possível"). Mudar para o próprio status é no-op, não erro.
 */
export function canSetStatus(point: BoardPoint, to: PointStatus): boolean {
  if (point.status === to) return true;
  if (to === "feito") return point.isDefault || point.status === "aguardando_validacao";
  return true;
}

export const FEITO_REQUIRES_VALIDATION_MESSAGE =
  "Para marcar como Feito, o ponto precisa passar por Aguardando validação.";

/**
 * Opções do dropdown de status a partir do ponto: os selecionáveis (Feito
 * desabilitado no ponto avulso fora de "Aguardando validação" — ver
 * `canSetStatus`) e, se o ponto já saiu de "pendente", a opção de desfazer.
 * A coluna resultante segue `boardColumnOf` — ponto do checklist que volta a
 * "pendente" retorna à coluna Checklist FG; ponto avulso, à coluna Pendente.
 */
export function statusMenuOptions(
  point: BoardPoint
): { value: PointStatus; label: string; disabled: boolean }[] {
  const current = point.status;
  const options = SELECTABLE_STATUSES.map((s) => {
    const disabled = !canSetStatus(point, s);
    return {
      value: s,
      label: disabled
        ? `${POINT_STATUS_META[s].label} (após validação)`
        : POINT_STATUS_META[s].label,
      disabled,
    };
  });
  if (current !== "pendente") {
    options.push({ value: "pendente", label: "Voltar para pendente", disabled: false });
  }
  return options;
}

/* ── Colunas do Kanban ────────────────────────────────────────
   O board NÃO é 1:1 com o status: o checklist padrão da FG
   (`project_points.is_default`, cópia de checklist_template_items) fica retido
   numa coluna própria — "Checklist FG" — enquanto não for resolvido. Só os
   status resolvidos (CLOSED_STATUSES: feito, nao_possivel, nao_se_aplica)
   tiram o ponto de lá; "iniciado" e "aguardando_validacao" mudam apenas o
   pill do card. Pontos criados à mão nunca entram nessa coluna. A coluna
   "Não se aplica" é a última e fica recolhida por padrão (UI do board). */

export const CHECKLIST_COLUMN = "checklist" as const;

/** Uma coluna do board: a do checklist, ou uma coluna de status. */
export type BoardColumn = typeof CHECKLIST_COLUMN | PointStatus;

/** Ordem das colunas do Kanban (o checklist vem primeiro, em destaque). */
export const BOARD_COLUMN_ORDER: readonly BoardColumn[] = [
  CHECKLIST_COLUMN,
  "pendente",
  "iniciado",
  "aguardando_validacao",
  "feito",
  "nao_possivel",
  "nao_se_aplica",
];

export const CHECKLIST_COLUMN_META = {
  label: "Checklist FG",
  color: "var(--fg-vermelho)",
  weak: "var(--bordo-weak)",
};

/** Label/cor de qualquer coluna do board (checklist ou status). */
export function boardColumnMeta(column: BoardColumn) {
  return column === CHECKLIST_COLUMN
    ? CHECKLIST_COLUMN_META
    : POINT_STATUS_META[column];
}

/** Em que coluna este ponto aparece. */
export function boardColumnOf(point: BoardPoint): BoardColumn {
  return point.isDefault && !CLOSED_STATUSES.includes(point.status)
    ? CHECKLIST_COLUMN
    : point.status;
}

/**
 * Status resultante de soltar `point` na coluna `column` — ou `null` quando o
 * movimento é proibido (ou não muda nada). Regras:
 * - ponto do checklist só sai da coluna dele para um status resolvido
 *   ("feito"/"nao_possivel"/"nao_se_aplica"); soltar de volta em
 *   "Checklist FG" reabre o ponto (volta a "pendente");
 * - ponto criado à mão nunca entra na coluna do checklist;
 * - `canSetStatus`: ponto avulso só vai para "feito" a partir de
 *   "aguardando_validacao"; item do checklist pode ir direto.
 */
export function statusForDrop(
  point: BoardPoint,
  column: BoardColumn
): PointStatus | null {
  if (boardColumnOf(point) === column) return null; // já está aqui

  if (column === CHECKLIST_COLUMN) {
    return point.isDefault ? "pendente" : null;
  }
  if (point.isDefault && !CLOSED_STATUSES.includes(column)) return null;
  if (!canSetStatus(point, column)) return null;

  return column === point.status ? null : column;
}

/* ── Categorias (tags) dos pontos ─────────────────────────── */
export const CATEGORIES = [
  "Home",
  "Categoria/Departamento",
  "Produto",
  "Prateleira",
  "Carrinho",
  "Checkout",
  "SEO",
  "Performance",
  "Geral",
] as const;

export type Category = (typeof CATEGORIES)[number];

/* ── Status derivado de um projeto ────────────────────────── */
export type ProjectStatus = "a_iniciar" | "em_revisao" | "concluido";

export const PROJECT_STATUS_META: Record<
  ProjectStatus,
  { label: string; color: string; weak: string }
> = {
  a_iniciar: { label: "A iniciar", color: "var(--muted)", weak: "var(--bordo-weak)" },
  em_revisao: { label: "Em revisão", color: "var(--status-iniciado)", weak: "var(--pink-weak)" },
  concluido: { label: "Concluído", color: "var(--status-feito)", weak: "var(--green-weak)" },
};

/* ── Lógica de progresso (compartilhada cliente/servidor) ──── */

/**
 * Percentual (0–100, arredondado) de pontos auditados. Pontos que "não se
 * aplicam" saem da conta (nem total nem feitos) e vêm em `excluded`. Sem
 * nenhum ponto aplicável → 0% (como um projeto vazio). Espelhado no SQL de
 * `listProjectsWithProgress`/`getProjectProgress`.
 */
export function calcProgress(
  points: { status: PointStatus }[]
): { total: number; done: number; pct: number; excluded: number } {
  const excluded = points.filter((p) => EXCLUDED_STATUSES.includes(p.status)).length;
  const total = points.length - excluded;
  if (total === 0) return { total: 0, done: 0, pct: 0, excluded };
  const done = points.filter((p) => DONE_STATUSES.includes(p.status)).length;
  return { total, done, pct: Math.round((done / total) * 100), excluded };
}

/**
 * Texto da contagem de `excluded` (de `calcProgress`): "1 item não se aplica"
 * / "2 itens não se aplicam". Fonte única — cabeçalho do projeto e relatório.
 */
export function excludedCountLabel(n: number): string {
  return n === 1 ? "1 item não se aplica" : `${n} itens não se aplicam`;
}

/** Deriva o status do projeto a partir do percentual de conclusão. */
export function deriveProjectStatus(pct: number): ProjectStatus {
  if (pct <= 0) return "a_iniciar";
  if (pct >= 100) return "concluido";
  return "em_revisao";
}
