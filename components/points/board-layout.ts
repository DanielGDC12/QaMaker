/**
 * Larguras das colunas do Kanban (CSS grid) numa página fluida (100% da
 * largura). Colunas com cards dividem o espaço por igual, mas nunca ficam
 * abaixo de COLUMN_MIN — legibilidade antes de caber tudo: se a soma dos
 * mínimos passar da largura da janela, a página rola na horizontal. Coluna
 * vazia fica compacta (fração menor) — só serve de alvo de soltura. Coluna
 * recolhida ("Não se aplica", por padrão) é estreita.
 *
 * O título da coluna nunca quebra nem é cortado: toda trilha começa em
 * `min-content` — a largura do cabeçalho em uma linha (título + contagem,
 * de qualquer tamanho) — e o piso de cada tipo de coluna vai como
 * `min-width` na própria coluna (`columnMinWidth`). O corpo da coluna tem
 * `contain: inline-size`, então os cards não entram nessa conta.
 */
export const COLUMN_MIN = "14rem";
export const EMPTY_COLUMN_MIN = "10rem";
export const COLLAPSED_COLUMN_WIDTH = "9rem";

export type ColumnSpec = number | { count: number; collapsed?: boolean };

const specOf = (c: ColumnSpec) => (typeof c === "number" ? { count: c } : c);

export function boardGridTemplate(columns: readonly ColumnSpec[]): string {
  return columns
    .map((c) => {
      const spec = specOf(c);
      if (spec.collapsed) return "min-content";
      return spec.count === 0 ? "minmax(min-content, 0.6fr)" : "minmax(min-content, 1fr)";
    })
    .join(" ");
}

/**
 * Piso de largura de cada coluna, aplicado como `min-width` na própria
 * coluna (a trilha `min-content` respeita esse mínimo): com cards,
 * COLUMN_MIN; vazia, EMPTY_COLUMN_MIN; recolhida, COLLAPSED_COLUMN_WIDTH.
 */
export function columnMinWidth(column: ColumnSpec): string {
  const spec = specOf(column);
  if (spec.collapsed) return COLLAPSED_COLUMN_WIDTH;
  return spec.count === 0 ? EMPTY_COLUMN_MIN : COLUMN_MIN;
}
