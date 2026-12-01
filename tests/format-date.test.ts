import { describe, it, expect } from "vitest";
import {
  formatDate,
  formatDateLong,
  formatDateTime,
  formatRelativeTime,
} from "@/lib/format-date";

/** Instante a partir de um horário de Brasília (UTC−3, sem horário de verão). */
const brt = (isoLocal: string) => new Date(`${isoLocal}-03:00`);

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;

describe("formatação absoluta (fuso fixo America/Sao_Paulo)", () => {
  // 02:05 UTC do dia 27 ainda é dia 26 em Brasília — no fuso do processo
  // (UTC na Vercel) sairia "27/11, 02:05" e quebraria a hidratação.
  const instant = new Date("2026-11-27T02:05:00Z");

  it("formatDateTime usa o horário de Brasília", () => {
    expect(formatDateTime(instant)).toBe("26/11, 23:05");
  });

  it("formatDate usa o dia de Brasília", () => {
    expect(formatDate(instant)).toBe("26/11/2026");
  });

  it("formatDateLong usa abreviação fixa do mês", () => {
    expect(formatDateLong(instant)).toBe("26 de nov. de 2026");
    expect(formatDateLong(brt("2026-05-03T12:00:00"))).toBe("03 de mai. de 2026");
  });

  it("aceita string ISO e número (epoch), como vem serializado do servidor", () => {
    expect(formatDateTime("2026-11-27T02:05:00.000Z")).toBe("26/11, 23:05");
    expect(formatDateTime(instant.getTime())).toBe("26/11, 23:05");
  });

  it("meia-noite é 00:00, nunca 24:00", () => {
    expect(formatDateTime(brt("2026-11-27T00:00:00"))).toBe("27/11, 00:00");
  });

  it("é determinístico (mesma entrada → mesmo texto, sem depender do relógio)", () => {
    expect(formatDateTime(instant)).toBe(formatDateTime(new Date(instant)));
  });
});

describe("formatRelativeTime", () => {
  const now = brt("2026-11-27T10:00:00");
  const ago = (ms: number) => new Date(now.getTime() - ms);

  it("menos de 1 minuto (ou no futuro, por relógio adiantado) → agora", () => {
    expect(formatRelativeTime(now, now)).toBe("agora");
    expect(formatRelativeTime(ago(59 * SEC), now)).toBe("agora");
    expect(formatRelativeTime(ago(-5 * MIN), now)).toBe("agora");
  });

  it("minutos truncados (59min59s não vira 60 minutos)", () => {
    expect(formatRelativeTime(ago(MIN), now)).toBe("há 1 minuto");
    expect(formatRelativeTime(ago(5 * MIN + 59 * SEC), now)).toBe("há 5 minutos");
    expect(formatRelativeTime(ago(HOUR - SEC), now)).toBe("há 59 minutos");
  });

  it("horas truncadas: ~23h50 é 'há 23 horas'", () => {
    expect(formatRelativeTime(ago(HOUR), now)).toBe("há 1 hora");
    expect(formatRelativeTime(ago(23 * HOUR + 50 * MIN), now)).toBe("há 23 horas");
    expect(formatRelativeTime(ago(24 * HOUR - SEC), now)).toBe("há 23 horas");
  });

  it("nunca exibe 'há 24 horas' nem 'há 60 minutos' (varredura ao redor dos limites)", () => {
    for (let s = 23 * 3600; s <= 25 * 3600; s += 7) {
      expect(formatRelativeTime(ago(s * SEC), now)).not.toMatch(/24 horas/);
    }
    for (let s = 3500; s <= 3700; s++) {
      expect(formatRelativeTime(ago(s * SEC), now)).not.toMatch(/60 minutos/);
    }
  });

  it("a partir de 24h segue o calendário de Brasília", () => {
    expect(formatRelativeTime(ago(24 * HOUR), now)).toBe("ontem");
    // 26/11 às 08:00 → ontem; 25/11 às 11:00 (47h antes) → anteontem.
    expect(formatRelativeTime(brt("2026-11-26T08:00:00"), now)).toBe("ontem");
    expect(formatRelativeTime(brt("2026-11-25T11:00:00"), now)).toBe("anteontem");
    expect(formatRelativeTime(brt("2026-11-23T09:00:00"), now)).toBe("há 4 dias");
  });

  it("menos de 24h é sempre em horas, mesmo virando o dia", () => {
    // 26/11 às 23:00 → 27/11 às 10:00 = 11h.
    expect(formatRelativeTime(brt("2026-11-26T23:00:00"), now)).toBe("há 11 horas");
  });

  it("7 dias ou mais cai para data absoluta", () => {
    expect(formatRelativeTime(brt("2026-11-20T09:30:00"), now)).toBe("20/11, 09:30");
  });

  it("o limite do dia usa Brasília, não UTC", () => {
    // 27/11 01:00 BRT (= 04:00 UTC) vs. 25/11 23:30 BRT (= 26/11 02:30 UTC):
    // em BRT são 2 dias de calendário (anteontem); em UTC seria 1 (ontem).
    const lateNow = brt("2026-11-27T01:00:00");
    expect(formatRelativeTime(brt("2026-11-25T23:30:00"), lateNow)).toBe("anteontem");
  });
});
