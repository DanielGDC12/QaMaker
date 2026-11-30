/** Controles que têm ação própria dentro de um card/linha clicável. */
const INTERACTIVE = "a, button, input, select, textarea, label, video, [data-no-drag]";

/**
 * O clique no card/linha deve abrir o detalhe? Não, se veio de um controle
 * interno, de fora do container no DOM (evento que atravessou um portal ou
 * diálogo) ou se a pessoa está selecionando texto para copiar.
 */
export function shouldOpenFromClick(
  target: EventTarget | null,
  container: Element
): boolean {
  if (!(target instanceof Element) || !container.contains(target)) return false;
  const control = target.closest(INTERACTIVE);
  if (control && container.contains(control)) return false;
  return !window.getSelection()?.toString();
}
