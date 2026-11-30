/** Regras de validação de imagem — compartilhadas cliente e servidor. */

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
export const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const ACCEPT_ATTR = ACCEPTED_IMAGE_TYPES.join(",");

export function validateImageFile(
  file: { type: string; size: number }
): { ok: true } | { ok: false; error: string } {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type as never)) {
    return { ok: false, error: "Apenas JPEG, PNG e WebP são aceitos." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Imagem deve ter no máximo 2 MB." };
  }
  return { ok: true };
}

/** Item da área de transferência (subconjunto de `DataTransferItem`). */
interface ClipboardItemLike {
  kind: string;
  type: string;
  getAsFile(): File | null;
}

/**
 * Primeira imagem colada (Ctrl+V), ou null se o conteúdo não tiver imagem —
 * nesse caso o colar segue normal (texto vai para o campo focado). Não
 * valida: quem chama passa o arquivo por `validateImageFile`.
 */
export function firstClipboardImage(
  data: { items?: ArrayLike<ClipboardItemLike> | null } | null | undefined
): File | null {
  const items = data?.items;
  if (!items) return null;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}
