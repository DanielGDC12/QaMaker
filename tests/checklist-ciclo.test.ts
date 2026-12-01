import { describe, it, expect } from "vitest";
import {
  BOARD_COLUMN_ORDER,
  CHECKLIST_COLUMN,
  CLOSED_STATUSES,
  DONE_STATUSES,
  POINT_STATUSES,
  boardColumnOf,
  calcProgress,
  canReopen,
  canSetStatus,
  deriveProjectStatus,
  isReopening,
  statusForDrop,
  statusMenuOptions,
  type PointStatus,
} from "@/lib/constants";
import { parseChecklistItem, templateItemApplies } from "@/lib/checklist-template";
import { parseProjectInfo } from "@/lib/project-fields";
import {
  describeEvent,
  FG_ONLY_EVENT_TYPES,
  visibleEvents,
} from "@/lib/point-events";
import { reopenRecipient } from "@/lib/project-roles";
import {
  boardGridTemplate,
  columnMinWidth,
  COLLAPSED_COLUMN_WIDTH,
} from "@/components/points/board-layout";
import { pointReopenedMessage } from "@/lib/slack-messages";

const pts = (...statuses: PointStatus[]) => statuses.map((status) => ({ status }));

describe("progresso com “Não se aplica”", () => {
  it("sai do total (e dos feitos) — diferente de “Não possível”, que conta", () => {
    expect(calcProgress(pts("feito", "pendente", "nao_se_aplica", "nao_se_aplica"))).toEqual({
      total: 2,
      done: 1,
      pct: 50,
      excluded: 2,
    });
    expect(calcProgress(pts("nao_possivel", "pendente"))).toMatchObject({ total: 2, done: 1 });
  });

  it("projeto com tudo feito + itens que não se aplicam = 100% (concluído)", () => {
    const p = calcProgress(pts("feito", "nao_possivel", "nao_se_aplica"));
    expect(p.pct).toBe(100);
    expect(deriveProjectStatus(p.pct)).toBe("concluido");
  });

  it("nada aplicável → 0% (como projeto vazio)", () => {
    expect(calcProgress(pts("nao_se_aplica", "nao_se_aplica"))).toEqual({
      total: 0,
      done: 0,
      pct: 0,
      excluded: 2,
    });
  });

  it("“Não se aplica” não é status de conclusão, mas é resolvido", () => {
    expect(DONE_STATUSES).not.toContain("nao_se_aplica");
    expect(CLOSED_STATUSES).toContain("nao_se_aplica");
  });
});

describe("board com “Não se aplica”", () => {
  const checklist = (status: PointStatus) => ({ status, isDefault: true });
  const avulso = (status: PointStatus) => ({ status, isDefault: false });

  it("é a última coluna", () => {
    expect(BOARD_COLUMN_ORDER.at(-1)).toBe("nao_se_aplica");
  });

  it("ponto do checklist sai da coluna Checklist FG ao virar “Não se aplica”", () => {
    expect(boardColumnOf(checklist("nao_se_aplica"))).toBe("nao_se_aplica");
    expect(boardColumnOf(checklist("aguardando_validacao"))).toBe(CHECKLIST_COLUMN);
  });

  it("pode ser solto em “Não se aplica” de qualquer status (checklist e avulso)", () => {
    for (const s of POINT_STATUSES) {
      if (s === "nao_se_aplica") continue;
      expect(statusForDrop(checklist(s), "nao_se_aplica")).toBe("nao_se_aplica");
      expect(statusForDrop(avulso(s), "nao_se_aplica")).toBe("nao_se_aplica");
    }
  });

  it("voltar ao checklist reabre como pendente", () => {
    expect(statusForDrop(checklist("nao_se_aplica"), CHECKLIST_COLUMN)).toBe("pendente");
  });

  it("dropdown oferece “Não se aplica” livre (não exige validação)", () => {
    const opt = statusMenuOptions(avulso("pendente")).find((o) => o.value === "nao_se_aplica");
    expect(opt).toMatchObject({ disabled: false, label: "Não se aplica" });
    expect(canSetStatus(avulso("pendente"), "nao_se_aplica")).toBe(true);
  });

  it("coluna recolhida é estreita, mas nunca corta o título", () => {
    // Trilha do tamanho do cabeçalho em uma linha, com piso na coluna.
    expect(boardGridTemplate([{ count: 3, collapsed: true }])).toBe("min-content");
    expect(columnMinWidth({ count: 3, collapsed: true })).toBe(COLLAPSED_COLUMN_WIDTH);
    expect(boardGridTemplate([2, { count: 0 }]).split(") ")).toHaveLength(2);
  });
});

describe("checklist por plataforma/tipo de projeto", () => {
  const item = (platforms: string[], projectTypes: string[]) => ({ platforms, projectTypes });
  const vtexImplantacao = { platform: "vtex_io", projectType: "implantacao" };

  it("item sem escopo vale para todos", () => {
    expect(templateItemApplies(item([], []), vtexImplantacao)).toBe(true);
  });

  it("filtra por plataforma e por tipo (as duas condições)", () => {
    expect(templateItemApplies(item(["vtex_io"], []), vtexImplantacao)).toBe(true);
    expect(templateItemApplies(item(["nuvemshop"], []), vtexImplantacao)).toBe(false);
    expect(templateItemApplies(item([], ["migracao"]), vtexImplantacao)).toBe(false);
    expect(templateItemApplies(item(["vtex_io"], ["implantacao"]), vtexImplantacao)).toBe(true);
    expect(templateItemApplies(item(["vtex_io"], ["migracao"]), vtexImplantacao)).toBe(false);
  });

  it("projeto sem plataforma/tipo informado não filtra aquela dimensão", () => {
    const semNada = { platform: null, projectType: null };
    expect(templateItemApplies(item(["nuvemshop"], ["migracao"]), semNada)).toBe(true);
    const soPlataforma = { platform: "uappi", projectType: null };
    expect(templateItemApplies(item(["vtex_io"], ["migracao"]), soPlataforma)).toBe(false);
    expect(templateItemApplies(item(["uappi"], ["migracao"]), soPlataforma)).toBe(true);
  });

  it("validação do item do template", () => {
    const base = { category: "Home", title: "Login Google", subtitle: "" };
    expect(parseChecklistItem({ ...base, platforms: ["vtex_io", "vtex_io"], projectTypes: [] })).toMatchObject({
      ok: true,
      value: { platforms: ["vtex_io"], projectTypes: [] },
    });
    expect(parseChecklistItem({ ...base, platforms: ["shopify"] })).toEqual({
      ok: false,
      error: "Plataforma inválida.",
    });
    expect(parseChecklistItem({ ...base, projectTypes: ["redesign"] })).toEqual({
      ok: false,
      error: "Tipo de projeto inválido.",
    });
    // sem os campos = vale para todos (itens antigos)
    expect(parseChecklistItem(base)).toMatchObject({ ok: true, value: { platforms: [], projectTypes: [] } });
  });

  it("tipo de projeto no cadastro do projeto", () => {
    const links = { storeUrl: "", taskUrl: "", figmaUrl: "", adminUrl: "" };
    expect(parseProjectInfo({ platform: "", projectType: "migracao", ...links })).toMatchObject({
      ok: true,
      value: { projectType: "migracao" },
    });
    expect(parseProjectInfo({ platform: "", projectType: "x", ...links })).toEqual({
      ok: false,
      error: "Tipo de projeto inválido.",
    });
  });
});

describe("histórico do ponto", () => {
  const events = [
    { type: "status" },
    { type: "figma" },
    { type: "assignee" },
    { type: "edited" },
    { type: "reopened" },
  ];

  it("externo não recebe eventos internos da FG (Figma, responsável)", () => {
    expect(visibleEvents(events, "external").map((e) => e.type)).toEqual([
      "status",
      "edited",
      "reopened",
    ]);
    expect(visibleEvents(events, "fg")).toHaveLength(5);
    expect(FG_ONLY_EVENT_TYPES).toEqual(["figma", "assignee"]);
  });

  it("texto dos eventos", () => {
    expect(describeEvent({ type: "status", data: { from: "iniciado", to: "aguardando_validacao" } })).toBe(
      "moveu de Iniciado para Aguardando validação"
    );
    expect(describeEvent({ type: "edited", data: { fields: ["title", "subtitle"] } })).toBe(
      "editou o título e a descrição"
    );
    expect(describeEvent({ type: "media", data: { action: "added" } })).toBe("anexou um print");
    expect(describeEvent({ type: "figma", data: { to: true } })).toBe("marcou como previsto no Figma");
    expect(
      describeEvent({ type: "triage", data: { priority: { from: null, to: "alta" }, device: { from: "mobile", to: null } } })
    ).toBe("definiu a prioridade como Alta e removeu o dispositivo");
    expect(describeEvent({ type: "assignee", data: { to: "a@x", toName: "Ana" } })).toBe(
      "atribuiu a correção a Ana"
    );
    expect(describeEvent({ type: "reopened", data: { from: "feito", to: "iniciado", count: 2 } })).toBe(
      "reabriu o ponto: Feito → Iniciado (2ª reabertura)"
    );
  });
});

describe("reabertura", () => {
  it("só de pontos entregues (Aguardando validação ou Feito)", () => {
    expect(canReopen("feito")).toBe(true);
    expect(canReopen("aguardando_validacao")).toBe(true);
    for (const s of ["pendente", "iniciado", "nao_possivel", "nao_se_aplica"] as const) {
      expect(canReopen(s)).toBe(false);
    }
  });

  it("voltar de entregue para Iniciado/Pendente conta (botão, dropdown ou arraste)", () => {
    expect(isReopening("feito", "iniciado")).toBe(true);
    expect(isReopening("aguardando_validacao", "pendente")).toBe(true);
    expect(isReopening("feito", "nao_possivel")).toBe(false);
    expect(isReopening("iniciado", "pendente")).toBe(false);
    expect(isReopening("feito", "aguardando_validacao")).toBe(false);
  });

  it("aviso vai para o responsável pela correção, senão para o Dev", () => {
    expect(reopenRecipient({ assigneeEmail: "ana@x", devEmail: "dev@x" })).toBe("ana@x");
    expect(reopenRecipient({ assigneeEmail: null, devEmail: "dev@x" })).toBe("dev@x");
    expect(reopenRecipient({ assigneeEmail: null, devEmail: null })).toBeNull();
  });

  it("mensagem do Slack com motivo e link para o ponto", () => {
    const msg = pointReopenedMessage({
      origin: "https://qa.exemplo.com",
      projectId: "p1",
      projectName: "Guess",
      actorName: "Ana",
      pointId: "pt-1",
      pointTitle: "Banner",
      count: 2,
      reason: "ainda corta no mobile",
    });
    expect(msg.text).toBe("“Banner” foi reaberto (2ª vez) em Guess");
    const blocks = JSON.stringify(msg.blocks);
    expect(blocks).toContain("ainda corta no mobile");
    expect(blocks).toContain("/projetos/p1?ponto=pt-1");
  });
});
