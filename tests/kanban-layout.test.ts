import { describe, it, expect } from "vitest";
import {
  boardGridTemplate,
  COLUMN_MIN,
  EMPTY_COLUMN_MIN,
} from "@/components/points/board-layout";
import {
  BOARD_COLUMN_ORDER,
  CHECKLIST_COLUMN,
  SELECTABLE_STATUSES,
  boardColumnOf,
  statusMenuOptions,
} from "@/lib/constants";
import { firstClipboardImage, validateImageFile } from "@/lib/image";

const REM = 16;
const remOf = (v: string) => Number(v.replace("rem", "")) * REM;

describe("boardGridTemplate (5 colunas em 1440px)", () => {
  it("coluna com cards divide o espaço; coluna vazia fica compacta", () => {
    expect(boardGridTemplate([3, 0])).toBe(
      `minmax(${COLUMN_MIN}, 1fr) minmax(${EMPTY_COLUMN_MIN}, 0.6fr)`
    );
  });

  it("uma faixa por coluna, na ordem recebida", () => {
    expect(boardGridTemplate([0, 1, 0, 2, 61, 1]).split(") ")).toHaveLength(6);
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

describe("statusMenuOptions (dropdown de status)", () => {
  it("em pendente oferece só os status selecionáveis (sem 'voltar')", () => {
    expect(statusMenuOptions("pendente").map((o) => o.value)).toEqual([
      ...SELECTABLE_STATUSES,
    ]);
  });

  it("fora de pendente oferece 'Voltar para pendente' por último", () => {
    for (const s of ["feito", "iniciado", "aguardando_validacao", "nao_possivel"] as const) {
      const opts = statusMenuOptions(s);
      expect(opts.at(-1)).toEqual({
        value: "pendente",
        label: "Voltar para pendente",
        disabled: false,
      });
      expect(opts).toHaveLength(SELECTABLE_STATUSES.length + 1);
    }
  });

  it("ordem do fluxo: Iniciado → Aguardando validação → Feito → Não possível", () => {
    expect(statusMenuOptions("iniciado").map((o) => o.value).slice(0, 4)).toEqual([
      "iniciado",
      "aguardando_validacao",
      "feito",
      "nao_possivel",
    ]);
  });

  it("Feito só fica habilitado em Aguardando validação (ou se já é Feito)", () => {
    const feito = (s: Parameters<typeof statusMenuOptions>[0]) =>
      statusMenuOptions(s).find((o) => o.value === "feito")!;
    expect(feito("aguardando_validacao")).toMatchObject({ disabled: false, label: "Feito" });
    expect(feito("feito").disabled).toBe(false); // valor atual continua exibível
    for (const s of ["pendente", "iniciado", "nao_possivel"] as const) {
      expect(feito(s)).toMatchObject({ disabled: true, label: "Feito (após validação)" });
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
