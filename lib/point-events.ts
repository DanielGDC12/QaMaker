/**
 * Histórico do ponto (tabela `point_events`): tipos, visibilidade e texto da
 * linha do tempo. Funções puras — usadas na action, no modal e nos testes.
 */
import { POINT_STATUS_META, type PointStatus } from "@/lib/constants";
import { deviceLabel, priorityMeta } from "@/lib/point-fields";

export const POINT_EVENT_TYPES = [
  "status",
  "reopened",
  "edited",
  "media",
  "figma",
  "triage",
  "assignee",
] as const;

export type PointEventType = (typeof POINT_EVENT_TYPES)[number];

/**
 * Eventos de marcações internas da FG ("Previsto no Figma", responsável pela
 * correção): o externo nunca os recebe — senão o histórico vazaria dados que
 * a UI esconde dele.
 */
export const FG_ONLY_EVENT_TYPES: readonly PointEventType[] = ["figma", "assignee"];

/** Evento a gravar (o ator e a data entram na query). */
export interface PointEventInput {
  type: PointEventType;
  data: Record<string, unknown>;
}

export interface PointEventView {
  id: string;
  type: string;
  data: Record<string, unknown>;
  createdAt: Date | string;
  actorName: string;
}

/** Eventos que este visitante pode ver (o ponto em si já passou por assertCanView). */
export function visibleEvents<T extends { type: string }>(
  events: readonly T[],
  viewer: "fg" | "external"
): T[] {
  return viewer === "fg"
    ? [...events]
    : events.filter((e) => !FG_ONLY_EVENT_TYPES.includes(e.type as PointEventType));
}

const statusLabel = (s: unknown) =>
  POINT_STATUS_META[s as PointStatus]?.label ?? String(s ?? "—");

const FIELD_LABEL: Record<string, string> = {
  category: "a página",
  title: "o título",
  subtitle: "a descrição",
};

function list(items: string[]): string {
  return items.length <= 1
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

type Change = { from?: unknown; to?: unknown };

/** Texto do evento, depois do nome do ator ("Ana moveu de Iniciado para Feito"). */
export function describeEvent(e: { type: string; data: Record<string, unknown> }): string {
  const d = e.data ?? {};
  switch (e.type) {
    case "status":
      return `moveu de ${statusLabel(d.from)} para ${statusLabel(d.to)}`;
    case "reopened": {
      const count = typeof d.count === "number" ? ` (${d.count}ª reabertura)` : "";
      return `reabriu o ponto: ${statusLabel(d.from)} → ${statusLabel(d.to)}${count}`;
    }
    case "edited": {
      const fields = Array.isArray(d.fields)
        ? (d.fields as string[]).map((f) => FIELD_LABEL[f] ?? f)
        : [];
      return fields.length ? `editou ${list(fields)}` : "editou o ponto";
    }
    case "media":
      return d.action === "removed"
        ? "removeu o print"
        : d.action === "replaced"
          ? "trocou o print"
          : "anexou um print";
    case "figma":
      return d.to ? "marcou como previsto no Figma" : "desmarcou “previsto no Figma”";
    case "triage": {
      const parts: string[] = [];
      const p = d.priority as Change | undefined;
      if (p) {
        const label = priorityMeta(p.to as string)?.label;
        parts.push(label ? `a prioridade como ${label}` : "removeu a prioridade");
      }
      const dev = d.device as Change | undefined;
      if (dev) {
        const label = deviceLabel(dev.to as string);
        parts.push(label ? `o dispositivo como ${label}` : "removeu o dispositivo");
      }
      // "definiu X e Y" / "removeu …" — normaliza o verbo.
      const defs = parts.filter((x) => !x.startsWith("removeu"));
      const rems = parts.filter((x) => x.startsWith("removeu"));
      return [defs.length ? `definiu ${list(defs)}` : "", ...rems]
        .filter(Boolean)
        .join(" e ") || "alterou a triagem";
    }
    case "assignee":
      return d.toName
        ? `atribuiu a correção a ${String(d.toName)}`
        : "removeu o responsável pela correção";
    default:
      return "alterou o ponto";
  }
}
