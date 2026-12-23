/**
 * Painel geral (/painel): regras puras de "projeto parado" e "tempo até
 * 100%". As consultas ficam em `getDashboardData` (lib/db/queries.ts).
 */

import { effectiveAssignee } from "@/lib/project-roles";

/** Opções do seletor "parado há X dias" (padrão: 7). */
export const STALE_DAY_OPTIONS = [7, 14, 30] as const;
export type StaleDays = (typeof STALE_DAY_OPTIONS)[number];
export const DEFAULT_STALE_DAYS: StaleDays = 7;

export function parseStaleDays(raw: unknown): StaleDays {
  const v = Number(Array.isArray(raw) ? raw[0] : raw);
  return (STALE_DAY_OPTIONS as readonly number[]).includes(v)
    ? (v as StaleDays)
    : DEFAULT_STALE_DAYS;
}

export interface OpenByAssignee {
  email: string | null;
  name: string | null;
  open: number;
  /** Quantos dos abertos vieram do Dev do projeto (ponto sem responsável). */
  viaDev: number;
}

/**
 * Soma os pontos abertos por responsável efetivo (`effectiveAssignee`): uma
 * linha por pessoa, da maior para a menor. "Sem responsável" (email null) só
 * quando o ponto não tem responsável e o projeto não tem Dev.
 */
export function groupOpenByAssignee(
  rows: readonly {
    assigneeEmail: string | null;
    assigneeName: string | null;
    devEmail: string | null;
    devName: string | null;
    open: number;
  }[]
): OpenByAssignee[] {
  const byEmail = new Map<string | null, OpenByAssignee>();
  for (const r of rows) {
    const { email, viaDev } = effectiveAssignee(r);
    const entry = byEmail.get(email) ?? {
      email,
      name: email ? (viaDev ? r.devName : r.assigneeName) : null,
      open: 0,
      viaDev: 0,
    };
    entry.open += r.open;
    if (viaDev) entry.viaDev += r.open;
    byEmail.set(email, entry);
  }
  return [...byEmail.values()].sort((a, b) => b.open - a.open);
}

/** Marca do responsável na tabela: null = todos atribuídos diretamente. */
export function viaDevLabel(r: { open: number; viaDev: number }): string | null {
  if (r.viaDev === 0) return null;
  return r.viaDev === r.open ? "Dev do projeto" : `${r.viaDev} como Dev do projeto`;
}

const DAY_MS = 86_400_000;

/** Dias inteiros entre duas datas (arredonda para baixo). */
export function daysBetween(from: Date | string, to: Date | string): number {
  return Math.floor((new Date(to).getTime() - new Date(from).getTime()) / DAY_MS);
}

/**
 * Projeto parado: ainda não concluído e sem nenhuma atividade (ponto
 * alterado, comentário, histórico) há pelo menos `days` dias.
 */
export function isStale(
  p: { pct: number; total: number; lastActivity: Date | string },
  now: Date | string,
  days: number
): boolean {
  if (p.total > 0 && p.pct >= 100) return false;
  return daysBetween(p.lastActivity, now) >= days;
}

/** A atividade mais recente entre várias datas (ignora nulos). */
export function latestDate(...dates: (Date | string | null | undefined)[]): Date {
  let best = 0;
  for (const d of dates) {
    if (!d) continue;
    const t = new Date(d).getTime();
    if (t > best) best = t;
  }
  return new Date(best);
}

/**
 * Tempo médio até 100%, em dias, dos projetos concluídos. Usa
 * `completedAt` (gravado a partir da migração 0013) e, para os que já
 * estavam em 100% antes disso, a aproximação = última atualização de ponto.
 */
export function averageCompletion(
  projects: readonly {
    pct: number;
    total: number;
    createdAt: Date | string;
    completedAt: Date | string | null;
    lastPointUpdate: Date | string | null;
  }[]
): { avgDays: number | null; count: number; approximated: number } {
  let sum = 0;
  let count = 0;
  let approximated = 0;
  for (const p of projects) {
    if (p.total === 0 || p.pct < 100) continue;
    const end = p.completedAt ?? p.lastPointUpdate;
    if (!end) continue;
    if (!p.completedAt) approximated++;
    sum += Math.max(0, (new Date(end).getTime() - new Date(p.createdAt).getTime()) / DAY_MS);
    count++;
  }
  return { avgDays: count ? sum / count : null, count, approximated };
}

/** "3,5 dias" / "1 dia" / "menos de 1 dia". */
export function formatDays(days: number): string {
  if (days < 1) return "menos de 1 dia";
  const rounded = Math.round(days * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
  return `${text} ${rounded === 1 ? "dia" : "dias"}`;
}
