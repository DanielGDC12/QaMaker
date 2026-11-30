/**
 * Larguras das colunas do Kanban (CSS grid). As 6 colunas (Checklist FG,
 * Pendente, Iniciado, Aguardando validação, Feito, Não possível) cabem em
 * 1440px: a área útil é ~1336px, então cada coluna com cards divide o espaço
 * por igual (mínimo 12.5rem) e a coluna vazia fica compacta (fração menor,
 * mínimo 9.5rem) — só serve de alvo de soltura. Abaixo da soma dos mínimos
 * (~1270px de board, janela < 1350px) o board volta a rolar na horizontal.
 */
export const COLUMN_MIN = "12.5rem";
export const EMPTY_COLUMN_MIN = "9.5rem";

export function boardGridTemplate(cardCounts: readonly number[]): string {
  return cardCounts
    .map((n) =>
      n === 0 ? `minmax(${EMPTY_COLUMN_MIN}, 0.6fr)` : `minmax(${COLUMN_MIN}, 1fr)`
    )
    .join(" ");
}
