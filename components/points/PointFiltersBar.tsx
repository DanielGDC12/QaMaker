"use client";

import { BOARD_COLUMN_ORDER, CHECKLIST_COLUMN, POINT_STATUS_META, type PointStatus } from "@/lib/constants";
import { DEVICES, PRIORITIES } from "@/lib/point-fields";
import { activeFilterCount, NONE, type PointFilters } from "@/lib/point-filters";
import styles from "./PointFiltersBar.module.css";

/** Status na ordem do fluxo (a mesma das colunas do Kanban). */
const STATUS_OPTIONS = BOARD_COLUMN_ORDER.filter(
  (c): c is PointStatus => c !== CHECKLIST_COLUMN
);

interface Props {
  filters: PointFilters;
  onChange: (next: PointFilters) => void;
  isFG: boolean;
  users: { email: string; name: string }[];
}

/**
 * Filtros da página do projeto (além dos chips de página): status,
 * responsável pela correção e "Fora do Figma" (FG-only), prioridade e
 * dispositivo. Combinam entre si e com a busca; o board leva tudo para a URL.
 */
export function PointFiltersBar({ filters, onChange, isFG, users }: Props) {
  const set = (patch: Partial<PointFilters>) => onChange({ ...filters, ...patch });
  const active = activeFilterCount(filters);

  return (
    <div className={styles.bar} role="group" aria-label="Filtros dos pontos">
      <span className={styles.title}>Filtrar</span>

      <select
        className={styles.select}
        data-active={filters.status ? "" : undefined}
        value={filters.status ?? ""}
        onChange={(e) => set({ status: (e.target.value || null) as PointStatus | null })}
        aria-label="Filtrar por status"
      >
        <option value="">Status: todos</option>
        {STATUS_OPTIONS.map((s) => (
          <option key={s} value={s}>
            {POINT_STATUS_META[s].label}
          </option>
        ))}
      </select>

      {isFG && (
        <select
          className={styles.select}
          data-active={filters.assignee ? "" : undefined}
          value={filters.assignee ?? ""}
          onChange={(e) => set({ assignee: e.target.value || null })}
          aria-label="Filtrar por responsável pela correção"
        >
          <option value="">Responsável: todos</option>
          <option value={NONE}>Sem responsável</option>
          {users.map((u) => (
            <option key={u.email} value={u.email}>
              {u.name}
            </option>
          ))}
        </select>
      )}

      <select
        className={styles.select}
        data-active={filters.priority ? "" : undefined}
        value={filters.priority ?? ""}
        onChange={(e) =>
          set({ priority: (e.target.value || null) as PointFilters["priority"] })
        }
        aria-label="Filtrar por prioridade"
      >
        <option value="">Prioridade: todas</option>
        {PRIORITIES.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
        <option value={NONE}>Sem prioridade</option>
      </select>

      <select
        className={styles.select}
        data-active={filters.device ? "" : undefined}
        value={filters.device ?? ""}
        onChange={(e) =>
          set({ device: (e.target.value || null) as PointFilters["device"] })
        }
        aria-label="Filtrar por dispositivo"
      >
        <option value="">Dispositivo: todos</option>
        {DEVICES.map((d) => (
          <option key={d.value} value={d.value}>
            {d.label}
          </option>
        ))}
      </select>

      {isFG && (
        <button
          type="button"
          className={styles.toggle}
          aria-pressed={filters.outOfScope}
          onClick={() => set({ outOfScope: !filters.outOfScope })}
          title="Pontos avulsos não previstos no Figma inicial"
        >
          Fora do Figma
        </button>
      )}

      {active > 0 && (
        <button
          type="button"
          className={styles.clear}
          onClick={() =>
            onChange({ ...filters, status: null, assignee: null, priority: null, device: null, outOfScope: false })
          }
        >
          Limpar filtros ({active})
        </button>
      )}
    </div>
  );
}
