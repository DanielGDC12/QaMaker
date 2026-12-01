import { describe, it, expect } from "vitest";
import {
  DEFAULT_REPORT_OPTIONS,
  buildReport,
  parseReportQuery,
  parseStoredReportOptions,
  reportOptionsToQuery,
  type ReportComment,
  type ReportPointInput,
} from "@/lib/report";
import {
  averageCompletion,
  daysBetween,
  formatDays,
  isStale,
  latestDate,
  parseStaleDays,
} from "@/lib/dashboard";
import { isPublicPath } from "@/lib/public-paths";
import { excludedCountLabel, type PointStatus } from "@/lib/constants";

let seq = 0;
function pt(over: Partial<ReportPointInput> = {}): ReportPointInput {
  seq++;
  return {
    id: `p${seq}`,
    category: "Home",
    title: `Ponto ${seq}`,
    subtitle: null,
    status: "pendente" as PointStatus,
    displayOrder: seq,
    errorImageUrl: null,
    isDefault: false,
    inFigma: true,
    priority: null,
    device: null,
    reopenCount: 0,
    createdByIsExternal: false,
    assigneeName: null,
    ...over,
  };
}

const NO_COMMENTS = new Map<string, ReportComment[]>();

describe("opções do relatório", () => {
  it("lê as flags da URL (objeto ou URLSearchParams)", () => {
    expect(parseReportQuery({})).toEqual(DEFAULT_REPORT_OPTIONS);
    expect(parseReportQuery({ ocultarChecklist: "1", escopo: "1" })).toEqual({
      hideChecklist: true,
      separateOutOfScope: true,
    });
    expect(parseReportQuery(new URLSearchParams("escopo=sim"))).toEqual({
      hideChecklist: false,
      separateOutOfScope: true,
    });
    expect(parseReportQuery({ ocultarChecklist: ["1", "0"] }).hideChecklist).toBe(true);
    expect(parseReportQuery({ ocultarChecklist: "true" }).hideChecklist).toBe(false);
  });

  it("monta a querystring de volta (vazia no padrão)", () => {
    expect(reportOptionsToQuery(DEFAULT_REPORT_OPTIONS)).toBe("");
    const opts = { hideChecklist: true, separateOutOfScope: true };
    expect(reportOptionsToQuery(opts)).toBe("?ocultarChecklist=1&escopo=1");
    expect(parseReportQuery(new URLSearchParams(reportOptionsToQuery(opts).slice(1)))).toEqual(
      opts
    );
  });

  it("opções gravadas no link: só aceita booleano true", () => {
    expect(parseStoredReportOptions(null)).toEqual(DEFAULT_REPORT_OPTIONS);
    expect(parseStoredReportOptions("x")).toEqual(DEFAULT_REPORT_OPTIONS);
    expect(parseStoredReportOptions({ hideChecklist: "true", separateOutOfScope: 1 })).toEqual(
      DEFAULT_REPORT_OPTIONS
    );
    expect(parseStoredReportOptions({ hideChecklist: true, separateOutOfScope: true })).toEqual({
      hideChecklist: true,
      separateOutOfScope: true,
    });
  });
});

describe("buildReport", () => {
  it("ordena por página (ordem canônica) e depois por ordem, numerando como o board", () => {
    const a = pt({ category: "Checkout", displayOrder: 1 });
    const b = pt({ category: "Home", displayOrder: 5 });
    const c = pt({ category: "Home", displayOrder: 2 });
    const d = pt({ category: "Página legada", displayOrder: 0 });
    const r = buildReport([a, b, c, d], NO_COMMENTS, DEFAULT_REPORT_OPTIONS, "fg");
    expect(r.groups.map((g) => g.category)).toEqual(["Home", "Checkout", "Página legada"]);
    expect(r.groups[0].points.map((p) => [p.id, p.number])).toEqual([
      [c.id, 1],
      [b.id, 2],
    ]);
    expect(r.groups[2].points[0].number).toBe(4);
  });

  it("totais por status (sem a coluna Checklist) e por página, e o %", () => {
    const pts = [
      pt({ status: "feito" }),
      pt({ status: "nao_possivel" }),
      pt({ status: "pendente", category: "Produto" }),
      pt({ status: "nao_se_aplica", category: "Produto" }),
    ];
    const r = buildReport(pts, NO_COMMENTS, DEFAULT_REPORT_OPTIONS, "fg");
    expect(r.count).toBe(4);
    expect(r.statusTotals.map((s) => s.status)).toEqual([
      "pendente",
      "iniciado",
      "aguardando_validacao",
      "feito",
      "nao_possivel",
      "nao_se_aplica",
    ]);
    expect(Object.fromEntries(r.statusTotals.map((s) => [s.status, s.count]))).toMatchObject({
      pendente: 1,
      feito: 1,
      nao_possivel: 1,
      nao_se_aplica: 1,
    });
    // "Não se aplica" sai do total; feito + não possível contam.
    expect(r.progress).toEqual({ total: 3, done: 2, pct: 67, excluded: 1 });
    expect(r.categoryTotals).toEqual([
      { category: "Home", total: 2, open: 0 },
      { category: "Produto", total: 2, open: 1 },
    ]);
  });

  it("ocultar o checklist tira os pontos padrão de tudo, mas mantém a numeração do board", () => {
    const chk = pt({ isDefault: true, status: "pendente" });
    const avulso = pt({ status: "feito" });
    const r = buildReport(
      [chk, avulso],
      NO_COMMENTS,
      { ...DEFAULT_REPORT_OPTIONS, hideChecklist: true },
      "fg"
    );
    expect(r.count).toBe(1);
    expect(r.progress.pct).toBe(100);
    expect(r.groups.flatMap((g) => g.points).map((p) => [p.id, p.number])).toEqual([
      [avulso.id, 2],
    ]);
  });

  it("separa 'Fora do escopo' (avulso fora do Figma, exceto 'não se aplica') só se pedido", () => {
    const fora = pt({ inFigma: false });
    const dentro = pt({ inFigma: true });
    const chk = pt({ isDefault: true, inFigma: false });
    const na = pt({ inFigma: false, status: "nao_se_aplica" });
    const all = [fora, dentro, chk, na];

    const junto = buildReport(all, NO_COMMENTS, DEFAULT_REPORT_OPTIONS, "fg");
    expect(junto.outOfScope).toEqual([]);
    expect(junto.groups.flatMap((g) => g.points)).toHaveLength(4);

    const sep = buildReport(
      all,
      NO_COMMENTS,
      { ...DEFAULT_REPORT_OPTIONS, separateOutOfScope: true },
      "fg"
    );
    expect(sep.outOfScope.flatMap((g) => g.points).map((p) => p.id)).toEqual([fora.id]);
    expect(sep.groups.flatMap((g) => g.points).map((p) => p.id)).toEqual([
      dentro.id,
      chk.id,
      na.id,
    ]);
    // Os totais continuam valendo para o relatório inteiro.
    expect(sep.count).toBe(4);
  });

  it("anexa os comentários de cada ponto", () => {
    const a = pt();
    const comments = new Map<string, ReportComment[]>([
      [a.id, [{ id: "c1", body: "Ok", createdAt: "2026-11-01T10:00:00Z", authorName: "Ana" }]],
    ]);
    const r = buildReport([a, pt()], comments, DEFAULT_REPORT_OPTIONS, "fg");
    const [first, second] = r.groups[0].points;
    expect(first.comments).toHaveLength(1);
    expect(second.comments).toEqual([]);
  });

  it("versão pública não expõe responsável, selo 'Qa Cliente' nem reaberturas", () => {
    const p = pt({ assigneeName: "Dev Interno", createdByIsExternal: true, reopenCount: 2 });
    const fg = buildReport([p], NO_COMMENTS, DEFAULT_REPORT_OPTIONS, "fg");
    expect(fg.groups[0].points[0]).toMatchObject({
      assigneeName: "Dev Interno",
      createdByIsExternal: true,
      reopenCount: 2,
    });
    const pub = buildReport([p], NO_COMMENTS, DEFAULT_REPORT_OPTIONS, "public");
    expect(pub.groups[0].points[0]).toMatchObject({
      assigneeName: null,
      createdByIsExternal: false,
      reopenCount: 0,
    });
  });

  it("contagem de 'não se aplica' no singular e no plural", () => {
    expect(excludedCountLabel(1)).toBe("1 item não se aplica");
    expect(excludedCountLabel(2)).toBe("2 itens não se aplicam");
    expect(excludedCountLabel(12)).toBe("12 itens não se aplicam");
  });

  it("projeto sem pontos: relatório vazio, 0%", () => {
    const r = buildReport([], NO_COMMENTS, DEFAULT_REPORT_OPTIONS, "public");
    expect(r.count).toBe(0);
    expect(r.groups).toEqual([]);
    expect(r.categoryTotals).toEqual([]);
    expect(r.progress.pct).toBe(0);
  });
});

describe("painel — projetos parados", () => {
  const now = new Date("2026-12-01T12:00:00Z");

  it("seletor de dias aceita só 7/14/30", () => {
    expect(parseStaleDays(undefined)).toBe(7);
    expect(parseStaleDays("14")).toBe(14);
    expect(parseStaleDays(["30"])).toBe(30);
    expect(parseStaleDays("10")).toBe(7);
    expect(parseStaleDays("abc")).toBe(7);
  });

  it("dias inteiros entre datas", () => {
    expect(daysBetween("2026-11-24T12:00:00Z", now)).toBe(7);
    expect(daysBetween("2026-11-24T12:00:01Z", now)).toBe(6);
  });

  it("parado = não concluído e sem atividade há X+ dias", () => {
    const old = "2026-11-20T00:00:00Z";
    expect(isStale({ pct: 40, total: 10, lastActivity: old }, now, 7)).toBe(true);
    expect(isStale({ pct: 40, total: 10, lastActivity: old }, now, 14)).toBe(false);
    expect(isStale({ pct: 100, total: 10, lastActivity: old }, now, 7)).toBe(false);
    // Sem pontos não é "concluído" — se ninguém mexe, está parado.
    expect(isStale({ pct: 0, total: 0, lastActivity: old }, now, 7)).toBe(true);
    expect(isStale({ pct: 40, total: 10, lastActivity: now }, now, 7)).toBe(false);
  });

  it("última atividade = a data mais recente, ignorando nulos", () => {
    expect(
      latestDate("2026-11-01T00:00:00Z", null, new Date("2026-11-05T00:00:00Z"), undefined)
    ).toEqual(new Date("2026-11-05T00:00:00Z"));
  });
});

describe("painel — tempo médio até 100%", () => {
  const created = "2026-11-01T00:00:00Z";

  it("usa completed_at e aproxima pela última atualização dos antigos", () => {
    const r = averageCompletion([
      { pct: 100, total: 5, createdAt: created, completedAt: "2026-11-03T00:00:00Z", lastPointUpdate: null },
      { pct: 100, total: 5, createdAt: created, completedAt: null, lastPointUpdate: "2026-11-05T00:00:00Z" },
      { pct: 80, total: 5, createdAt: created, completedAt: null, lastPointUpdate: "2026-11-02T00:00:00Z" },
      { pct: 0, total: 0, createdAt: created, completedAt: null, lastPointUpdate: null },
    ]);
    expect(r).toEqual({ avgDays: 3, count: 2, approximated: 1 });
  });

  it("sem projeto concluído → sem média", () => {
    expect(averageCompletion([])).toEqual({ avgDays: null, count: 0, approximated: 0 });
  });

  it("formata em dias (PT-BR)", () => {
    expect(formatDays(0.4)).toBe("menos de 1 dia");
    expect(formatDays(1)).toBe("1 dia");
    expect(formatDays(3)).toBe("3 dias");
    expect(formatDays(3.46)).toBe("3,5 dias");
  });
});

describe("rotas públicas (proxy)", () => {
  it("login, erro de acesso, convite externo e relatório público", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/acesso-restrito")).toBe(true);
    expect(isPublicPath("/acesso/abc123")).toBe(true);
    expect(isPublicPath("/r/abc123")).toBe(true);
  });

  it("o resto exige login (inclui o prefixo sem token e nomes parecidos)", () => {
    expect(isPublicPath("/r/")).toBe(false);
    expect(isPublicPath("/r")).toBe(false);
    expect(isPublicPath("/acesso/")).toBe(false);
    expect(isPublicPath("/relatorio")).toBe(false);
    expect(isPublicPath("/loginx")).toBe(false);
    expect(isPublicPath("/painel")).toBe(false);
    expect(isPublicPath("/projetos/1/relatorio")).toBe(false);
  });
});
