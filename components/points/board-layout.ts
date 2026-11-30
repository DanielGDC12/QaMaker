/**
 * Larguras das colunas do Kanban (CSS grid) numa página fluida (100% da
 * largura). Colunas com cards dividem o espaço por igual, mas nunca ficam
 * abaixo de COLUMN_MIN — legibilidade antes de caber tudo: se a soma dos
 * mínimos passar da largura da janela, a página rola na horizontal. Coluna
 * vazia fica compacta (fração menor) — só serve de alvo de soltura.
 */
export const COLUMN_MIN = "14rem";
export const EMPTY_COLUMN_MIN = "10rem";

export function boardGridTemplate(cardCounts: readonly number[]): string {
  return cardCounts
    .map((n) =>
      n === 0 ? `minmax(${EMPTY_COLUMN_MIN}, 0.6fr)` : `minmax(${COLUMN_MIN}, 1fr)`
    )
    .join(" ");
}
