/**
 * Formatação de datas da UI — fonte única. Tudo é exibido no fuso da FG
 * (America/Sao_Paulo), nunca no fuso do processo: o servidor roda em UTC na
 * Vercel e o navegador em BRT, e um `Intl.DateTimeFormat` sem `timeZone`
 * gera textos diferentes nos dois lados → erro de hidratação (React #418).
 *
 * As strings são montadas a partir das partes NUMÉRICAS do Intl (dia, mês,
 * hora…), não do `format()` pronto: separadores e abreviações variam entre
 * versões de ICU (Node × navegador) e também quebrariam a hidratação.
 */

export const APP_TIME_ZONE = "America/Sao_Paulo";

type DateInput = Date | string | number;

const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Abreviações fixas (iguais às do Intl pt-BR "short"), sem depender de ICU. */
const MONTHS_SHORT = [
  "jan.",
  "fev.",
  "mar.",
  "abr.",
  "mai.",
  "jun.",
  "jul.",
  "ago.",
  "set.",
  "out.",
  "nov.",
  "dez.",
] as const;

interface ZonedParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
}

function toDate(d: DateInput): Date {
  return d instanceof Date ? d : new Date(d);
}

/** Componentes de data/hora no fuso da FG. */
function zonedParts(d: DateInput): ZonedParts {
  const out: Record<string, number> = {};
  for (const p of partsFmt.formatToParts(toDate(d))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    // Alguns motores ainda devolvem "24" à meia-noite mesmo com h23.
    hour: out.hour % 24,
    minute: out.minute,
  };
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "26/11, 23:05" — trilha de auditoria (card, lista, modal). */
export function formatDateTime(d: DateInput): string {
  const p = zonedParts(d);
  return `${pad2(p.day)}/${pad2(p.month)}, ${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** "26/11/2026" — acessos externos, tokens. */
export function formatDate(d: DateInput): string {
  const p = zonedParts(d);
  return `${pad2(p.day)}/${pad2(p.month)}/${p.year}`;
}

/** "26 de nov. de 2026" — lista de projetos. */
export function formatDateLong(d: DateInput): string {
  const p = zonedParts(d);
  return `${pad2(p.day)} de ${MONTHS_SHORT[p.month - 1]} de ${p.year}`;
}

/** Nº do dia-calendário (no fuso da FG) — para "ontem" seguir o calendário. */
function calendarDay(d: DateInput): number {
  const p = zonedParts(d);
  return Date.UTC(p.year, p.month - 1, p.day) / 86_400_000;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Tempo relativo curto ("há 3 horas", "ontem"). Função PURA: o "agora" vem
 * de fora (ver `useNow`), então servidor e cliente nunca divergem.
 *
 * As unidades são truncadas, não arredondadas: 23h50 é "há 23 horas" (nunca
 * "há 24 horas"); a partir de 24h vale o calendário — "ontem", "anteontem",
 * "há N dias" — e de 7 dias em diante cai para a data absoluta. Datas no
 * futuro (relógio do cliente atrasado) contam como "agora".
 */
export function formatRelativeTime(d: DateInput, now: DateInput): string {
  const elapsed = Math.floor((toDate(now).getTime() - toDate(d).getTime()) / 1000);

  if (elapsed < MINUTE) return "agora";
  if (elapsed < HOUR) {
    const m = Math.floor(elapsed / MINUTE);
    return m === 1 ? "há 1 minuto" : `há ${m} minutos`;
  }
  if (elapsed < DAY) {
    const h = Math.floor(elapsed / HOUR);
    return h === 1 ? "há 1 hora" : `há ${h} horas`;
  }

  // ≥ 24h: pelo menos 1 dia de calendário de diferença.
  const days = Math.max(1, calendarDay(now) - calendarDay(d));
  if (days === 1) return "ontem";
  if (days === 2) return "anteontem";
  if (days < 7) return `há ${days} dias`;
  return formatDateTime(d);
}
