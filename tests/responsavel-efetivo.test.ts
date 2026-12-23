import { describe, it, expect } from "vitest";
import { groupOpenByAssignee, viaDevLabel } from "@/lib/dashboard";
import { effectiveAssignee } from "@/lib/project-roles";
import { missingProjectInfo } from "@/lib/project-fields";

describe("responsável efetivo", () => {
  it("responsável pela correção; sem ele, o Dev do projeto; senão ninguém", () => {
    expect(effectiveAssignee({ assigneeEmail: "ana@x", devEmail: "dev@x" })).toEqual({
      email: "ana@x",
      viaDev: false,
    });
    expect(effectiveAssignee({ assigneeEmail: null, devEmail: "dev@x" })).toEqual({
      email: "dev@x",
      viaDev: true,
    });
    expect(effectiveAssignee({ assigneeEmail: null, devEmail: null })).toEqual({
      email: null,
      viaDev: false,
    });
  });
});

describe("painel — pontos abertos por responsável efetivo", () => {
  const row = (
    assignee: string | null,
    dev: string | null,
    open: number
  ) => ({
    assigneeEmail: assignee,
    assigneeName: assignee && `Nome ${assignee}`,
    devEmail: dev,
    devName: dev && `Nome ${dev}`,
    open,
  });

  it("uma linha por pessoa, somando projetos, da maior para a menor", () => {
    const r = groupOpenByAssignee([
      row("ana", "bia", 2),
      row(null, "bia", 5),
      row(null, "ana", 1),
      row("ana", null, 1),
      row(null, null, 3),
    ]);
    expect(r).toEqual([
      { email: "bia", name: "Nome bia", open: 5, viaDev: 5 },
      { email: "ana", name: "Nome ana", open: 4, viaDev: 1 },
      { email: null, name: null, open: 3, viaDev: 0 },
    ]);
  });

  it("“Sem responsável” só existe sem responsável e sem Dev", () => {
    const r = groupOpenByAssignee([row(null, "bia", 5), row("ana", null, 1)]);
    expect(r.some((x) => x.email === null)).toBe(false);
  });

  it("marca “Dev do projeto” (tudo ou parte)", () => {
    expect(viaDevLabel({ open: 5, viaDev: 5 })).toBe("Dev do projeto");
    expect(viaDevLabel({ open: 4, viaDev: 1 })).toBe("1 como Dev do projeto");
    expect(viaDevLabel({ open: 4, viaDev: 0 })).toBeNull();
  });
});

describe("cadastro incompleto do projeto", () => {
  it("lista o que falta entre plataforma e URL da loja", () => {
    expect(missingProjectInfo({ platform: null, storeUrl: null })).toEqual([
      "plataforma",
      "URL da loja",
    ]);
    expect(missingProjectInfo({ platform: "vtex_io", storeUrl: null })).toEqual(["URL da loja"]);
    expect(missingProjectInfo({ platform: "vtex_io", storeUrl: "https://a.com" })).toEqual([]);
  });
});
