import { deviceLabel, priorityMeta } from "@/lib/point-fields";
import { CLOSED_STATUSES, type PointStatus } from "@/lib/constants";
import styles from "./TriageBadges.module.css";

/** Selo de prioridade (Bloqueante → Baixa). Nada se não houver prioridade. */
export function PriorityBadge({ value }: { value: string | null }) {
  const meta = priorityMeta(value);
  if (!meta) return null;
  return (
    <span
      className={styles.priority}
      style={{ color: meta.color, background: meta.weak }}
      title={`Prioridade: ${meta.label}`}
    >
      {meta.label}
    </span>
  );
}

const DESKTOP = (
  <path d="M3 5h18v11H3zM8 20h8M12 16v4" />
);
const MOBILE = (
  <path d="M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 18h2" />
);

/** Ícone do dispositivo (desktop, mobile ou os dois). Nada se não informado. */
export function DeviceBadge({ value }: { value: string | null }) {
  const label = deviceLabel(value);
  if (!label) return null;
  return (
    <span className={styles.device} title={`Dispositivo: ${label}`} aria-label={`Dispositivo: ${label}`}>
      {(value === "desktop" || value === "ambos") && (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {DESKTOP}
        </svg>
      )}
      {(value === "mobile" || value === "ambos") && (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {MOBILE}
        </svg>
      )}
    </span>
  );
}

/**
 * Reabertura: enquanto o ponto não volta a ser resolvido, selo "Reaberto"
 * em destaque; depois, só o contador discreto (↺ N) — histórico de qualidade.
 */
export function ReopenBadge({ count, status }: { count: number; status: PointStatus }) {
  if (count <= 0) return null;
  const vezes = `${count} ${count === 1 ? "vez" : "vezes"}`;
  return CLOSED_STATUSES.includes(status) ? (
    <span className={styles.reopenCount} title={`Reaberto ${vezes}`}>
      ↺ {count}
    </span>
  ) : (
    <span className={styles.reopened} title={`Validação reprovou — reaberto ${vezes}`}>
      Reaberto{count > 1 ? ` ↺${count}` : ""}
    </span>
  );
}

/** Responsável pela correção: iniciais + nome (FG-only — o externo recebe null). */
export function AssigneeBadge({
  name,
  avatarUrl,
  compact = false,
}: {
  name: string | null;
  avatarUrl?: string | null;
  compact?: boolean;
}) {
  if (!name) return null;
  return (
    <span className={styles.assignee} title={`Responsável pela correção: ${name}`}>
      <span className={styles.assigneeAvatar} aria-hidden>
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt="" referrerPolicy="no-referrer" />
        ) : (
          name.trim().charAt(0).toUpperCase()
        )}
      </span>
      {!compact && <span className={styles.assigneeName}>{name}</span>}
    </span>
  );
}
