import { describe, it, expect } from "vitest";
import {
  pointAuditLine,
  actorDisplayName,
  type PointAuditSource,
} from "@/lib/point-audit";

const base: PointAuditSource = {
  isDefault: false,
  wasUpdated: false,
  createdByName: "Pedro Tristão",
  createdByAvatarUrl: "https://img/pedro.png",
  updatedByName: null,
  updatedByAvatarUrl: null,
  updatedAt: "2026-11-27T13:00:00.000Z",
};

describe("pointAuditLine", () => {
  it("ponto alterado → 'Atualizado por' quem alterou", () => {
    expect(
      pointAuditLine({
        ...base,
        wasUpdated: true,
        updatedByName: "Ana Souza",
        updatedByAvatarUrl: "https://img/ana.png",
      })
    ).toEqual({
      verb: "Atualizado por",
      name: "Ana Souza",
      avatarUrl: "https://img/ana.png",
      at: base.updatedAt,
    });
  });

  it("ponto criado à mão e nunca alterado → 'Criado por' o autor", () => {
    expect(pointAuditLine(base)).toEqual({
      verb: "Criado por",
      name: "Pedro Tristão",
      avatarUrl: "https://img/pedro.png",
      at: base.updatedAt,
    });
  });

  it("ponto do checklist nunca alterado → sem linha (não é 'Atualizado por' o criador do projeto)", () => {
    expect(pointAuditLine({ ...base, isDefault: true })).toBeNull();
  });

  it("ponto do checklist alterado → 'Atualizado por'", () => {
    expect(
      pointAuditLine({
        ...base,
        isDefault: true,
        wasUpdated: true,
        updatedByName: "Pedro Tristão",
      })?.verb
    ).toBe("Atualizado por");
  });
});

describe("actorDisplayName", () => {
  it("externo usa o nome do share", () => {
    expect(actorDisplayName("0b6f…uuid", "João — Loja Centro", null)).toBe(
      "João — Loja Centro"
    );
  });

  it("FG usa users.name (como nos comentários), não a parte local do e-mail", () => {
    expect(
      actorDisplayName("pedro.tristao@agenciafg.com.br", null, "Pedro Tristão")
    ).toBe("Pedro Tristão");
  });

  it("FG sem linha em users cai na parte local do e-mail", () => {
    expect(actorDisplayName("pedro.tristao@agenciafg.com.br", null, null)).toBe(
      "pedro.tristao"
    );
    expect(actorDisplayName("pedro.tristao@agenciafg.com.br", null, "  ")).toBe(
      "pedro.tristao"
    );
  });

  it("share inexistente vira 'Convidado'; sem ator, null", () => {
    expect(actorDisplayName("8c1d2f0e-0000-4000-8000-000000000000", null, null)).toBe(
      "Convidado"
    );
    expect(actorDisplayName(null, null, null)).toBeNull();
  });
});
