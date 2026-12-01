/**
 * Filtros da lista /projetos (combináveis com as abas de status): busca por
 * nome, pessoa (Dev OU Atendimento, ou "sem responsável") e plataforma.
 * Tudo vive na URL (?q=&pessoa=&plataforma=) e é aplicado no servidor.
 */
import { isPlatform, type Platform } from "@/lib/project-fields";

export const NO_RESPONSIBLE = "sem-responsavel" as const;
export const NO_PLATFORM = "sem-plataforma" as const;

export interface ProjectFilters {
  q: string;
  /** E-mail (Dev ou Atendimento) ou NO_RESPONSIBLE (falta um dos dois). */
  pessoa: string | null;
  plataforma: Platform | typeof NO_PLATFORM | null;
}

type Query = Record<string, string | string[] | undefined>;

function first(query: Query, key: string): string {
  const raw = query[key];
  return ((Array.isArray(raw) ? raw[0] : raw) ?? "").trim();
}

export function parseProjectFilters(query: Query): ProjectFilters {
  const q = first(query, "q").slice(0, 120);
  const pessoa = first(query, "pessoa");
  const plataforma = first(query, "plataforma");
  return {
    q,
    pessoa: pessoa && pessoa.length <= 320 ? pessoa : null,
    plataforma:
      plataforma === NO_PLATFORM || isPlatform(plataforma) ? plataforma : null,
  };
}

/** Busca sem acento e sem caixa ("sao" acha "São Paulo"). */
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export interface FilterableProject {
  name: string;
  platform: string | null;
  devEmail: string | null;
  atendimentoEmail: string | null;
}

/** Projeto sem Dev ou sem Atendimento (destacado na lista). */
export function missingResponsible(p: FilterableProject): boolean {
  return !p.devEmail || !p.atendimentoEmail;
}

export function matchesProjectFilters(
  p: FilterableProject,
  f: ProjectFilters
): boolean {
  if (f.q && !normalizeSearch(p.name).includes(normalizeSearch(f.q))) return false;
  if (f.pessoa) {
    if (f.pessoa === NO_RESPONSIBLE) {
      if (!missingResponsible(p)) return false;
    } else if (p.devEmail !== f.pessoa && p.atendimentoEmail !== f.pessoa) {
      return false;
    }
  }
  if (f.plataforma) {
    if (f.plataforma === NO_PLATFORM ? p.platform !== null : p.platform !== f.plataforma)
      return false;
  }
  return true;
}

/** Querystring da lista mantendo os filtros e trocando só o que mudou. */
export function projectListHref(
  current: ProjectFilters & { status: string | null },
  patch: Partial<Record<"status" | "q" | "pessoa" | "plataforma", string | null>>
): string {
  const next = { ...current, ...patch };
  const params = new URLSearchParams();
  if (next.status && next.status !== "todos") params.set("status", next.status);
  if (next.q) params.set("q", next.q);
  if (next.pessoa) params.set("pessoa", next.pessoa);
  if (next.plataforma) params.set("plataforma", next.plataforma);
  const qs = params.toString();
  return qs ? `/projetos?${qs}` : "/projetos";
}
