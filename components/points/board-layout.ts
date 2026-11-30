/**
 * Larguras das colunas do Kanban (CSS grid). As 5 colunas cabem em 1440px:
 * a área útil é ~1336px, então cada coluna com cards divide o espaço por
 * igual (mínimo 14rem) e a coluna vazia fica compacta (fração menor, mínimo
 * 10.5rem) — só serve de alvo de soltura. Abaixo da soma dos mínimos
 * (~1180px) o board volta a rolar na horizontal.
 */
export const COLUMN_MIN = "14rem";
export const EMPTY_COLUMN_MIN = "10.5rem";

export function boardGridTemplate(cardCounts: readonly number[]): string {
  return cardCounts
    .map((n) =>
      n === 0 ? `minmax(${EMPTY_COLUMN_MIN}, 0.6fr)` : `minmax(${COLUMN_MIN}, 1fr)`
    )
    .join(" ");
}
