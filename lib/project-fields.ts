/**
 * Dados do projeto além do nome: plataforma da loja e links de referência
 * (loja/homologação, link da tarefa, Figma, Admin). Fonte única da validação
 * — usada na criação do projeto e na edição (ambas FG-only).
 */
import { normalizeProjectUrl } from "@/lib/project-links";

/**
 * Plataformas suportadas. Guardadas como texto validado aqui (não enum do
 * Postgres): incluir uma nova é só acrescentar nesta lista, sem migração.
 */
export const PLATFORMS = [
  { value: "vtex_io", label: "VTEX IO" },
  { value: "vtex_faststore", label: "VTEX FastStore" },
  { value: "linx_commerce", label: "Linx Commerce" },
  { value: "nuvemshop", label: "Nuvemshop" },
  { value: "uappi", label: "Uappi" },
  { value: "wordpress", label: "WordPress" },
  { value: "outra", label: "Outra" },
] as const;

export type Platform = (typeof PLATFORMS)[number]["value"];

export function isPlatform(value: unknown): value is Platform {
  return PLATFORMS.some((p) => p.value === value);
}

/** Rótulo da plataforma (valor legado/desconhecido aparece como veio). */
export function platformLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return PLATFORMS.find((p) => p.value === value)?.label ?? value;
}

/**
 * Tipo de projeto — com a plataforma, decide quais itens do Checklist FG o
 * projeto recebe (ver `templateItemApplies` em lib/checklist-template.ts).
 */
export const PROJECT_TYPES = [
  { value: "implantacao", label: "Implantação" },
  { value: "replicacao_layout", label: "Replicação de layout" },
  { value: "migracao", label: "Migração" },
] as const;

export type ProjectType = (typeof PROJECT_TYPES)[number]["value"];

export function isProjectType(value: unknown): value is ProjectType {
  return PROJECT_TYPES.some((t) => t.value === value);
}

export function projectTypeLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return PROJECT_TYPES.find((t) => t.value === value)?.label ?? value;
}

/** Os links do projeto, na ordem em que aparecem no cabeçalho. */
export const PROJECT_LINK_FIELDS = [
  { key: "storeUrl", label: "Loja" },
  { key: "taskUrl", label: "Link da tarefa" },
  { key: "figmaUrl", label: "Figma" },
  { key: "adminUrl", label: "Admin" },
] as const;

export type ProjectLinkKey = (typeof PROJECT_LINK_FIELDS)[number]["key"];

export type ProjectInfo = {
  platform: Platform | null;
  projectType: ProjectType | null;
} & Record<ProjectLinkKey, string | null>;

/**
 * O que falta no cadastro essencial (plataforma e URL da loja) — alimenta a
 * faixa "Complete os dados do projeto". Vazio = completo.
 */
export function missingProjectInfo(p: {
  platform: string | null;
  storeUrl: string | null;
}): string[] {
  const missing: string[] = [];
  if (!p.platform) missing.push("plataforma");
  if (!p.storeUrl) missing.push("URL da loja");
  return missing;
}

export type ProjectInfoInput = {
  platform: string;
  /** Opcional para quem ainda não envia o tipo (vazio = não informado). */
  projectType?: string;
} & Record<ProjectLinkKey, string>;

/**
 * Valida plataforma + links. Vazio = "não informado" (null). Cada URL passa
 * por `normalizeProjectUrl` (só http/https, sem usuário/senha embutidos).
 * O erro já vem com o nome do campo ("Figma: Link inválido.").
 */
export function parseProjectInfo(
  input: ProjectInfoInput
): { ok: true; value: ProjectInfo } | { ok: false; error: string } {
  const rawPlatform = input.platform.trim();
  if (rawPlatform && !isPlatform(rawPlatform)) {
    return { ok: false, error: "Plataforma inválida." };
  }
  const rawType = (input.projectType ?? "").trim();
  if (rawType && !isProjectType(rawType)) {
    return { ok: false, error: "Tipo de projeto inválido." };
  }

  const links = {} as Record<ProjectLinkKey, string | null>;
  for (const { key, label } of PROJECT_LINK_FIELDS) {
    const res = normalizeProjectUrl(input[key] ?? "");
    if (!res.ok) return { ok: false, error: `${label}: ${res.error}` };
    links[key] = res.url;
  }

  return {
    ok: true,
    value: {
      platform: rawPlatform ? (rawPlatform as Platform) : null,
      projectType: rawType ? (rawType as ProjectType) : null,
      ...links,
    },
  };
}
