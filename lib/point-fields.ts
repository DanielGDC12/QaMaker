/**
 * Campos de triagem do ponto: prioridade, dispositivo e responsável pela
 * correção. Todos opcionais (null = não informado). Fonte única de valores,
 * rótulos e validação — UI, actions e /api/ext/cards.
 *
 * Visibilidade: prioridade e dispositivo são vistos pelo ator externo (que
 * também os define nos próprios pontos); o responsável é FG-only — nem chega
 * ao externo (zerado em `getProjectPoints`).
 */

export const PRIORITIES = [
  { value: "bloqueante", label: "Bloqueante", color: "#b3001b", weak: "rgba(179, 0, 27, 0.1)" },
  { value: "alta", label: "Alta", color: "#c2410c", weak: "rgba(194, 65, 12, 0.11)" },
  { value: "media", label: "Média", color: "#a16207", weak: "rgba(161, 98, 7, 0.12)" },
  { value: "baixa", label: "Baixa", color: "#6d6a6b", weak: "rgba(109, 106, 107, 0.12)" },
] as const;

export type Priority = (typeof PRIORITIES)[number]["value"];

export const DEVICES = [
  { value: "desktop", label: "Desktop" },
  { value: "mobile", label: "Mobile" },
  { value: "ambos", label: "Desktop e mobile" },
] as const;

export type Device = (typeof DEVICES)[number]["value"];

export function isPriority(value: unknown): value is Priority {
  return PRIORITIES.some((p) => p.value === value);
}
export function isDevice(value: unknown): value is Device {
  return DEVICES.some((d) => d.value === value);
}

export function priorityMeta(value: string | null | undefined) {
  return PRIORITIES.find((p) => p.value === value) ?? null;
}
export function deviceLabel(value: string | null | undefined): string | null {
  return DEVICES.find((d) => d.value === value)?.label ?? null;
}

type Parsed<T> = { ok: true; value: T | null } | { ok: false; error: string };

/** Vazio → null; valor da lista → ele; qualquer outra coisa → erro. */
export function parsePriority(raw: unknown): Parsed<Priority> {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v) return { ok: true, value: null };
  return isPriority(v) ? { ok: true, value: v } : { ok: false, error: "Prioridade inválida." };
}

export function parseDevice(raw: unknown): Parsed<Device> {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v) return { ok: true, value: null };
  return isDevice(v) ? { ok: true, value: v } : { ok: false, error: "Dispositivo inválido." };
}

/**
 * Leitura tolerante para a extensão (/api/ext/cards): campo ausente OU
 * inválido vira null — a extensão atual não envia nada disso e não pode
 * passar a receber erro (mesma política da categoria inválida → padrão).
 */
export function lenientPointFields(raw: {
  priority?: unknown;
  device?: unknown;
}): { priority: Priority | null; device: Device | null } {
  const p = parsePriority(raw.priority);
  const d = parseDevice(raw.device);
  return { priority: p.ok ? p.value : null, device: d.ok ? d.value : null };
}
