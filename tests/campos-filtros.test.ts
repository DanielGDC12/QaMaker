import { describe, it, expect } from "vitest";
import { parseProjectInfo, platformLabel, PLATFORMS } from "@/lib/project-fields";
import {
  lenientPointFields,
  parseDevice,
  parsePriority,
} from "@/lib/point-fields";
import {
  activeFilterCount,
  EMPTY_FILTERS,
  isOutOfScope,
  matchesPointFilters,
  NONE,
  parsePointFilters,
  pointFiltersToParams,
  type FilterablePoint,
} from "@/lib/point-filters";
import {
  matchesProjectFilters,
  missingResponsible,
  NO_PLATFORM,
  NO_RESPONSIBLE,
  parseProjectFilters,
  projectListHref,
} from "@/lib/project-filters";
import { pointAssignedMessage } from "@/lib/slack-messages";

const emptyInfo = { platform: "", storeUrl: "", runrunUrl: "", figmaUrl: "", adminUrl: "" };

describe("parseProjectInfo (plataforma + links do projeto)", () => {
  it("tudo vazio → nulls (dados antigos continuam 'não informado')", () => {
    expect(parseProjectInfo(emptyInfo)).toEqual({
      ok: true,
      value: { platform: null, projectType: null, storeUrl: null, runrunUrl: null, figmaUrl: null, adminUrl: null },
    });
  });

  it("valida plataforma e normaliza as URLs", () => {
    const res = parseProjectInfo({
      ...emptyInfo,
      platform: "vtex_io",
      storeUrl: "loja.com.br",
      runrunUrl: "https://runrun.it/pt-BR/tasks/123",
    });
    expect(res).toMatchObject({
      ok: true,
      value: { platform: "vtex_io", storeUrl: "https://loja.com.br/", runrunUrl: "https://runrun.it/pt-BR/tasks/123" },
    });
  });

  it("recusa plataforma fora da lista", () => {
    expect(parseProjectInfo({ ...emptyInfo, platform: "shopify" })).toEqual({
      ok: false,
      error: "Plataforma inválida.",
    });
  });

  it("erro de URL vem com o nome do campo; credenciais e javascript: não passam", () => {
    expect(parseProjectInfo({ ...emptyInfo, runrunUrl: "javascript:alert(1)" })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^Runrun: /),
    });
    expect(parseProjectInfo({ ...emptyInfo, storeUrl: "https://user:senha@loja.com" })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^Loja: /),
    });
  });

  it("rótulos das plataformas", () => {
    expect(PLATFORMS.map((p) => p.label)).toEqual([
      "VTEX IO", "VTEX FastStore", "Linx Commerce", "Nuvemshop", "Uappi", "WordPress", "Outra",
    ]);
    expect(platformLabel("nuvemshop")).toBe("Nuvemshop");
    expect(platformLabel(null)).toBeNull();
  });
});

describe("prioridade e dispositivo", () => {
  it("vazio → null; valor da lista → ok; resto → erro (actions)", () => {
    expect(parsePriority("")).toEqual({ ok: true, value: null });
    expect(parsePriority(null)).toEqual({ ok: true, value: null });
    expect(parsePriority("bloqueante")).toEqual({ ok: true, value: "bloqueante" });
    expect(parsePriority("urgente")).toEqual({ ok: false, error: "Prioridade inválida." });
    expect(parseDevice("ambos")).toEqual({ ok: true, value: "ambos" });
    expect(parseDevice("tablet")).toEqual({ ok: false, error: "Dispositivo inválido." });
  });

  it("extensão: ausente ou inválido vira null, nunca erro (não quebra a extensão atual)", () => {
    expect(lenientPointFields({})).toEqual({ priority: null, device: null });
    expect(lenientPointFields({ priority: "xpto", device: 42 })).toEqual({ priority: null, device: null });
    expect(lenientPointFields({ priority: "alta", device: "mobile" })).toEqual({
      priority: "alta",
      device: "mobile",
    });
  });
});

const point = (over: Partial<FilterablePoint> = {}): FilterablePoint => ({
  category: "Home",
  status: "pendente",
  assigneeEmail: null,
  priority: null,
  device: null,
  isDefault: false,
  inFigma: false,
  ...over,
});

describe("filtros do projeto (URL)", () => {
  const query = {
    pagina: "Home",
    status: "iniciado",
    resp: "ana@agenciafg.com.br",
    prioridade: "alta",
    dispositivo: "mobile",
    escopo: "fora",
  };

  it("FG lê todos os filtros da URL", () => {
    expect(parsePointFilters(query, "fg")).toEqual({
      category: "Home",
      status: "iniciado",
      assignee: "ana@agenciafg.com.br",
      priority: "alta",
      device: "mobile",
      outOfScope: true,
    });
  });

  it("externo: responsável e 'Fora do Figma' são descartados", () => {
    expect(parsePointFilters(query, "external")).toMatchObject({
      assignee: null,
      outOfScope: false,
      priority: "alta",
      device: "mobile",
    });
  });

  it("valores inválidos são ignorados", () => {
    expect(
      parsePointFilters({ status: "xpto", prioridade: "urgente", dispositivo: "tv" }, "fg")
    ).toEqual(EMPTY_FILTERS);
  });

  it("ida e volta pela URL", () => {
    const f = parsePointFilters(query, "fg");
    const params = new URLSearchParams(
      Object.entries(pointFiltersToParams(f)).filter(([, v]) => v !== null) as [string, string][]
    );
    expect(parsePointFilters(params, "fg")).toEqual(f);
  });

  it("filtros se combinam (E)", () => {
    const f = { ...EMPTY_FILTERS, status: "iniciado" as const, priority: "alta" as const };
    expect(matchesPointFilters(point({ status: "iniciado", priority: "alta" }), f)).toBe(true);
    expect(matchesPointFilters(point({ status: "iniciado", priority: "baixa" }), f)).toBe(false);
    expect(matchesPointFilters(point({ status: "pendente", priority: "alta" }), f)).toBe(false);
  });

  it("'sem responsável' e 'sem prioridade'", () => {
    expect(matchesPointFilters(point(), { ...EMPTY_FILTERS, assignee: NONE })).toBe(true);
    expect(matchesPointFilters(point({ assigneeEmail: "a@x" }), { ...EMPTY_FILTERS, assignee: NONE })).toBe(false);
    expect(matchesPointFilters(point(), { ...EMPTY_FILTERS, priority: NONE })).toBe(true);
    expect(matchesPointFilters(point({ priority: "media" }), { ...EMPTY_FILTERS, priority: NONE })).toBe(false);
  });

  it("dispositivo: Mobile/Desktop incluem 'Desktop e mobile'; 'Desktop e mobile' só ele", () => {
    const mobile = { ...EMPTY_FILTERS, device: "mobile" as const };
    expect(matchesPointFilters(point({ device: "mobile" }), mobile)).toBe(true);
    expect(matchesPointFilters(point({ device: "ambos" }), mobile)).toBe(true);
    expect(matchesPointFilters(point({ device: "desktop" }), mobile)).toBe(false);
    const ambos = { ...EMPTY_FILTERS, device: "ambos" as const };
    expect(matchesPointFilters(point({ device: "mobile" }), ambos)).toBe(false);
  });

  it("busca ativa ignora só o chip de página", () => {
    const f = { ...EMPTY_FILTERS, category: "Checkout", priority: "alta" as const };
    const p = point({ category: "Home", priority: "alta" });
    expect(matchesPointFilters(p, f)).toBe(false);
    expect(matchesPointFilters(p, f, { ignoreCategory: true })).toBe(true);
  });

  it("contagem de filtros ativos não inclui o chip de página", () => {
    expect(activeFilterCount({ ...EMPTY_FILTERS, category: "Home" })).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTERS, status: "feito", outOfScope: true })).toBe(2);
  });
});

describe("fora do escopo (pedidos fora do layout aprovado)", () => {
  it("só ponto avulso e não previsto no Figma", () => {
    const s = "pendente" as const;
    expect(isOutOfScope({ isDefault: false, inFigma: false, status: s })).toBe(true);
    expect(isOutOfScope({ isDefault: false, inFigma: true, status: s })).toBe(false);
    // checklist padrão nunca entra na conta
    expect(isOutOfScope({ isDefault: true, inFigma: false, status: s })).toBe(false);
  });

  it("“Não se aplica” não entra no orçamento de horas extras", () => {
    expect(
      isOutOfScope({ isDefault: false, inFigma: false, status: "nao_se_aplica" })
    ).toBe(false);
  });

  it("o filtro usa a mesma regra do contador", () => {
    const pts = [
      point(),
      point({ inFigma: true }),
      point({ isDefault: true }),
      point({ isDefault: true, inFigma: true }),
    ];
    const f = { ...EMPTY_FILTERS, outOfScope: true };
    expect(pts.filter((p) => matchesPointFilters(p, f)).length).toBe(
      pts.filter(isOutOfScope).length
    );
  });
});

describe("filtros da lista /projetos", () => {
  const proj = (over = {}) => ({
    name: "Loja São Paulo",
    platform: "vtex_io",
    devEmail: "dev@x",
    atendimentoEmail: "atd@x",
    ...over,
  });

  it("busca por nome sem acento e sem caixa", () => {
    const f = parseProjectFilters({ q: "sao paulo" });
    expect(matchesProjectFilters(proj(), f)).toBe(true);
    expect(matchesProjectFilters(proj({ name: "Guess" }), f)).toBe(false);
  });

  it("Pessoa casa com Dev OU Atendimento", () => {
    expect(matchesProjectFilters(proj(), parseProjectFilters({ pessoa: "dev@x" }))).toBe(true);
    expect(matchesProjectFilters(proj(), parseProjectFilters({ pessoa: "atd@x" }))).toBe(true);
    expect(matchesProjectFilters(proj(), parseProjectFilters({ pessoa: "outro@x" }))).toBe(false);
  });

  it("'sem responsável' = falta Dev ou Atendimento", () => {
    const f = parseProjectFilters({ pessoa: NO_RESPONSIBLE });
    expect(matchesProjectFilters(proj({ atendimentoEmail: null }), f)).toBe(true);
    expect(matchesProjectFilters(proj(), f)).toBe(false);
    expect(missingResponsible(proj({ devEmail: null }))).toBe(true);
  });

  it("plataforma e 'sem plataforma'; inválida é ignorada", () => {
    expect(matchesProjectFilters(proj(), parseProjectFilters({ plataforma: "vtex_io" }))).toBe(true);
    expect(matchesProjectFilters(proj(), parseProjectFilters({ plataforma: "nuvemshop" }))).toBe(false);
    expect(matchesProjectFilters(proj({ platform: null }), parseProjectFilters({ plataforma: NO_PLATFORM }))).toBe(true);
    expect(parseProjectFilters({ plataforma: "shopify" }).plataforma).toBeNull();
  });

  it("links das abas preservam busca e filtros", () => {
    const state = { ...parseProjectFilters({ q: "guess", plataforma: "uappi" }), status: "todos" };
    expect(projectListHref(state, { status: "concluido" })).toBe(
      "/projetos?status=concluido&q=guess&plataforma=uappi"
    );
    expect(projectListHref(state, { q: null, plataforma: null })).toBe("/projetos");
  });
});

describe("aviso de atribuição (Slack)", () => {
  it("abre direto o ponto (?ponto=)", () => {
    const msg = pointAssignedMessage({
      origin: "https://qa.exemplo.com",
      projectId: "p1",
      projectName: "Guess",
      actorName: "Ana",
      pointId: "pt-9",
      pointTitle: "Banner",
    });
    expect(msg.text).toBe("Você é o responsável pela correção de “Banner” em Guess");
    expect(JSON.stringify(msg.blocks)).toContain("https://qa.exemplo.com/projetos/p1?ponto=pt-9");
  });
});
