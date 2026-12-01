/**
 * Estado de UI refletido na URL do projeto (?view=lista, ?ponto=<id>).
 *
 * Usa `window.history.replaceState`, que o App Router integra ao roteador
 * (ver docs "Linking and Navigating › Native History API"): troca a URL sem
 * navegação, sem nova entrada no histórico, sem rolar a página e sem refazer
 * o render do servidor — um `router.replace` buscaria o RSC da página de novo
 * (consultas ao banco) a cada abrir/fechar de modal.
 */
export function replaceUrlParams(patch: Record<string, string | null>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (url.href !== window.location.href) {
    window.history.replaceState(null, "", url.href);
  }
}

/* ── Preferência Kanban/Lista (por navegador) ─────────────────── */

export type BoardView = "kanban" | "lista";

const VIEW_STORAGE_KEY = "qam:board-view";

export function readStoredView(): BoardView | null {
  try {
    const v = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return v === "lista" || v === "kanban" ? v : null;
  } catch {
    return null; // storage bloqueado (modo privado, política do navegador)
  }
}

export function storeView(view: BoardView) {
  try {
    window.localStorage.setItem(VIEW_STORAGE_KEY, view);
  } catch {
    // sem storage: a URL continua guardando a escolha
  }
}

/** Assinatura para `useSyncExternalStore` (mudança feita em outra aba). */
export function subscribeStoredView(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === VIEW_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
