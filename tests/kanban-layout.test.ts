import { describe, it, expect } from "vitest";
import {
  boardGridTemplate,
  columnMinWidth,
  COLUMN_MIN,
  EMPTY_COLUMN_MIN,
} from "@/components/points/board-layout";
import {
  BOARD_COLUMN_ORDER,
  CHECKLIST_COLUMN,
  SELECTABLE_STATUSES,
  boardColumnOf,
  statusMenuOptions,
  type PointStatus,
} from "@/lib/constants";
import { firstClipboardImage, validateImageFile } from "@/lib/image";

const REM = 16;
const remOf = (v: string) => Number(v.replace("rem", "")) * REM;

describe("boardGridTemplate (5 colunas em 1440px)", () => {
  it("coluna com cards divide o espaço; coluna vazia fica compacta", () => {
    expect(boardGridTemplate([3, 0])).toBe(
      "minmax(min-content, 1fr) minmax(min-content, 0.6fr)"
    );
    // Piso de cada coluna (aplicado como min-width na própria coluna).
    expect(columnMinWidth(3)).toBe(COLUMN_MIN);
    expect(columnMinWidth(0)).toBe(EMPTY_COLUMN_MIN);
  });

  it("uma faixa por coluna, na ordem recebida", () => {
    expect(boardGridTemplate([0, 1, 0, 2, 61, 1]).split(") ")).toHaveLength(6);
  });

  it("título nunca quebra: toda trilha começa no tamanho do cabeçalho", () => {
    // "Aguardando validação" + contagem de 3 dígitos passa de 14rem — a
    // coluna cresce em vez de quebrar/cortar o título.
    for (const t of boardGridTemplate([0, 5, { count: 2, collapsed: true }]).split(/ (?=m)/)) {
      expect(t.startsWith("minmax(min-content") || t === "min-content").toBe(true);
    }
  });

  it("coluna com cards nunca fica abaixo do mínimo legível (página fluida)", () => {
    // Legibilidade antes de caber: abaixo disso a página rola na horizontal.
    expect(remOf(COLUMN_MIN)).toBeGreaterThanOrEqual(224);
    expect(remOf(EMPTY_COLUMN_MIN)).toBeLessThan(remOf(COLUMN_MIN));
    expect(BOARD_COLUMN_ORDER).toHaveLength(7); // inclui "Não se aplica" (recolhida)
  });

  it("em 1920px as 6 colunas com cards cabem sem rolar", () => {
    const available = 1920 - 15 /* barra de rolagem */ - 2 * 2 * REM;
    const gaps = 5 * 0.875 * REM;
    expect(6 * remOf(COLUMN_MIN) + gaps).toBeLessThanOrEqual(available);
  });
});

const avulso = (status: PointStatus) => ({ status, isDefault: false });
const checklist = (status: PointStatus) => ({ status, isDefault: true });

describe("statusMenuOptions (dropdown de status)", () => {
  it("em pendente oferece só os status selecionáveis (sem 'voltar')", () => {
    expect(statusMenuOptions(avulso("pendente")).map((o) => o.value)).toEqual([
      ...SELECTABLE_STATUSES,
    ]);
  });

  it("fora de pendente oferece 'Voltar para pendente' por último", () => {
    for (const s of ["feito", "iniciado", "aguardando_validacao", "nao_possivel"] as const) {
      const opts = statusMenuOptions(avulso(s));
      expect(opts.at(-1)).toEqual({
        value: "pendente",
        label: "Voltar para pendente",
        disabled: false,
      });
      expect(opts).toHaveLength(SELECTABLE_STATUSES.length + 1);
    }
  });

  it("ordem do fluxo: Iniciado → Aguardando validação → Feito → Não possível", () => {
    expect(statusMenuOptions(avulso("iniciado")).map((o) => o.value).slice(0, 4)).toEqual([
      "iniciado",
      "aguardando_validacao",
      "feito",
      "nao_possivel",
    ]);
  });

  it("ponto avulso: Feito só habilitado em Aguardando validação (ou se já é Feito)", () => {
    const feito = (s: PointStatus) =>
      statusMenuOptions(avulso(s)).find((o) => o.value === "feito")!;
    expect(feito("aguardando_validacao")).toMatchObject({ disabled: false, label: "Feito" });
    expect(feito("feito").disabled).toBe(false); // valor atual continua exibível
    for (const s of ["pendente", "iniciado", "nao_possivel"] as const) {
      expect(feito(s)).toMatchObject({ disabled: true, label: "Feito (após validação)" });
    }
  });

  it("item do Checklist FG: Feito habilitado em qualquer status", () => {
    for (const s of ["pendente", "iniciado", "aguardando_validacao", "nao_possivel"] as const) {
      expect(statusMenuOptions(checklist(s)).find((o) => o.value === "feito")).toEqual({
        value: "feito",
        label: "Feito",
        disabled: false,
      });
    }
  });

  it("voltar para pendente segue as regras do board", () => {
    // Ponto do checklist volta para a coluna Checklist FG…
    expect(boardColumnOf({ status: "pendente", isDefault: true })).toBe(CHECKLIST_COLUMN);
    // …e ponto avulso, para a coluna Pendente.
    expect(boardColumnOf({ status: "pendente", isDefault: false })).toBe("pendente");
  });
});

describe("firstClipboardImage (Ctrl+V)", () => {
  const file = (type: string) => new File([new Uint8Array(10)], "image.png", { type });
  const item = (kind: string, f: File | null, type = f?.type ?? "text/plain") => ({
    kind,
    type,
    getAsFile: () => f,
  });

  it("devolve a primeira imagem colada", () => {
    const png = file("image/png");
    expect(firstClipboardImage({ items: [item("string", null), item("file", png)] })).toBe(png);
  });

  it("texto, arquivo que não é imagem ou área vazia → null (colar segue normal)", () => {
    expect(firstClipboardImage({ items: [item("string", null)] })).toBeNull();
    expect(firstClipboardImage({ items: [item("file", file("application/pdf"))] })).toBeNull();
    expect(firstClipboardImage({ items: [] })).toBeNull();
    expect(firstClipboardImage(null)).toBeNull();
  });

  it("não valida — GIF colado chega e é barrado por validateImageFile", () => {
    const gif = firstClipboardImage({ items: [item("file", file("image/gif"))] });
    expect(gif).not.toBeNull();
    expect(validateImageFile(gif!).ok).toBe(false);
  });
});
