/**
 * Quebra um texto livre (descrição de ponto, comentário) em trechos de texto
 * e links http(s), para a UI renderizar `<a>` como elementos React — nunca
 * via `dangerouslySetInnerHTML`. Só reconhece URLs com esquema http/https
 * explícito; quebras de linha ficam intactas nos trechos de texto.
 */

export type TextSegment =
  | { type: "text"; value: string }
  | { type: "link"; value: string; href: string };

/** Candidato a URL: esquema http(s) seguido de tudo até um espaço/aspas/<>. */
const URL_CANDIDATE = /\bhttps?:\/\/[^\s<>"'`]+/gi;

/** Pontuação que encerra a frase, não a URL ("veja https://x.com."). */
const TRAILING_PUNCTUATION = ".,;:!?…*";
const CLOSING_TO_OPENING: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

function count(text: string, ch: string): number {
  let n = 0;
  for (const c of text) if (c === ch) n++;
  return n;
}

/**
 * Remove a pontuação final que pertence à frase. Parêntese/colchete final só
 * sai se estiver desbalanceado: "(https://x.com)" perde o ")", mas
 * "https://pt.wikipedia.org/wiki/Teste_(software)" o mantém.
 */
function trimTrailing(candidate: string): string {
  let url = candidate;
  while (url.length > 0) {
    const last = url[url.length - 1];
    const opening = CLOSING_TO_OPENING[last];
    if (TRAILING_PUNCTUATION.includes(last)) {
      url = url.slice(0, -1);
    } else if (opening && count(url, last) > count(url, opening)) {
      url = url.slice(0, -1);
    } else {
      break;
    }
  }
  return url;
}

/** href normalizado se for uma URL http(s) válida com host; senão null. */
function toHttpHref(candidate: string): string | null {
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function splitLinks(text: string): TextSegment[] {
  const out: TextSegment[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const prev = out[out.length - 1];
    if (prev?.type === "text") prev.value += value;
    else out.push({ type: "text", value });
  };

  let cursor = 0;
  for (const match of text.matchAll(URL_CANDIDATE)) {
    const start = match.index ?? 0;
    const value = trimTrailing(match[0]);
    const href = toHttpHref(value);
    if (!href) continue; // inválida: fica como texto comum

    pushText(text.slice(cursor, start));
    out.push({ type: "link", value, href });
    cursor = start + value.length;
  }
  pushText(text.slice(cursor));
  return out;
}
