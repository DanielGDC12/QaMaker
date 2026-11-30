/**
 * Dados do projeto além do nome: plataforma da loja e links de referência
 * (loja/homologação, task no Runrun, Figma, Admin). Fonte única da validação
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

/** Os links do projeto, na ordem em que aparecem no cabeçalho. */
export const PROJECT_LINK_FIELDS = [
  { key: "storeUrl", label: "Loja" },
  { key: "runrunUrl", label: "Runrun" },
  { key: "figmaUrl", label: "Figma" },
  { key: "adminUrl", label: "Admin" },
] as const;

export type ProjectLinkKey = (typeof PROJECT_LINK_FIELDS)[number]["key"];

export type ProjectInfo = { platform: Platform | null } & Record<
  ProjectLinkKey,
  string | null
>;

export type ProjectInfoInput = { platform: string } & Record<ProjectLinkKey, string>;

/**
 * Valida plataforma + links. Vazio = "não informado" (null). Cada URL passa
 * por `normalizeProjectUrl` (só http/https, sem usuário/senha embutidos).
 * O erro já vem com o nome do campo ("Runrun: Link inválido.").
 */
export function parseProjectInfo(
  input: ProjectInfoInput
): { ok: true; value: ProjectInfo } | { ok: false; error: string } {
  const rawPlatform = input.platform.trim();
  if (rawPlatform && !isPlatform(rawPlatform)) {
    return { ok: false, error: "Plataforma inválida." };
  }

  const links = {} as Record<ProjectLinkKey, string | null>;
  for (const { key, label } of PROJECT_LINK_FIELDS) {
    const res = normalizeProjectUrl(input[key] ?? "");
    if (!res.ok) return { ok: false, error: `${label}: ${res.error}` };
    links[key] = res.url;
  }

  return {
    ok: true,
    value: { platform: rawPlatform ? (rawPlatform as Platform) : null, ...links },
  };
}
