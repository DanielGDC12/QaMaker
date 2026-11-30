import { describe, it, expect } from "vitest";
import { confirmsProjectName } from "@/lib/project-delete";
import { isAssignableUser } from "@/lib/hidden-users";

describe("confirmsProjectName (excluir projeto)", () => {
  it("exige o nome exato, ignorando só espaços nas pontas", () => {
    expect(confirmsProjectName("Loja Centro", "Loja Centro")).toBe(true);
    expect(confirmsProjectName("  Loja Centro ", "Loja Centro")).toBe(true);
    expect(confirmsProjectName("loja centro", "Loja Centro")).toBe(false);
    expect(confirmsProjectName("Loja", "Loja Centro")).toBe(false);
  });

  it("nunca confirma com nome vazio", () => {
    expect(confirmsProjectName("", "")).toBe(false);
    expect(confirmsProjectName(" ", "  ")).toBe(false);
  });
});

describe("isAssignableUser (seletor de responsável)", () => {
  it("esconde a conta de teste 'Smoke Test'", () => {
    expect(isAssignableUser("smoke.test@agenciafg.com.br")).toBe(false);
    expect(isAssignableUser(" Smoke.Test@AgenciaFG.com.br ")).toBe(false);
  });

  it("mantém as pessoas", () => {
    expect(isAssignableUser("pedro.tristao@agenciafg.com.br")).toBe(true);
  });
});
