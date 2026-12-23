import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  CHECKLIST_CRITERIO_MAX,
  CHECKLIST_TITLE_MAX,
  parseChecklistItem,
  sameChecklistTitle,
} from "@/lib/checklist-template";

const sqlOf = (file: string) => readFileSync(`drizzle/${file}`, "utf8");

/** Strings literais ('…', com '' escapado) de um trecho de SQL. */
const literals = (sql: string) =>
  [...sql.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"));

// Títulos semeados pela 0009: ('categoria', 'título', …)
const templateTitles = sqlOf("0009_fast_meggan.sql")
  .split("\n")
  .filter((l) => /^\s+\('/.test(l))
  .map((l) => literals(l)[1]);

const migration = sqlOf("0014_criterio_checklist.sql");
// Linhas do seed: ('check_key', 'título', 'critério')
const seed = migration
  .split("\n")
  .filter((l) => /^\s+\('/.test(l))
  .map((l) => {
    const [checkKey, title, criterio] = literals(l);
    return { checkKey, title, criterio };
  });

const criterioOf = (title: string) =>
  seed.find((s) => sameChecklistTitle(s.title, title))?.criterio;

describe("seed do “Como verificar” (migração 0014)", () => {
  it("cada item do template casa com exatamente um critério pelo título", () => {
    expect(templateTitles).toHaveLength(32);
    expect(seed).toHaveLength(32);
    for (const title of templateTitles) {
      expect(seed.filter((s) => sameChecklistTitle(s.title, title)), title).toHaveLength(1);
    }
  });

  it("chaves únicas e estáveis (snake_case) e critérios válidos na tela", () => {
    expect(new Set(seed.map((s) => s.checkKey)).size).toBe(seed.length);
    for (const s of seed) {
      expect(s.checkKey).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(s.criterio.length).toBeGreaterThan(0);
      expect(s.criterio.length).toBeLessThanOrEqual(CHECKLIST_CRITERIO_MAX);
      expect(s.title.length).toBeLessThanOrEqual(CHECKLIST_TITLE_MAX);
    }
  });

  it("não troca itens parecidos (desktop/mobile, rodapé/topo, 301)", () => {
    expect(
      criterioOf("Mobile - Banners da Home estão direcionando para as páginas correspondentes?")
    ).toContain("375px");
    expect(
      criterioOf("Desktop - Banners da Home estão direcionando para as páginas correspondentes?")
    ).toContain("1440px");
    expect(
      criterioOf("Os Links do Topo estão direcionando para as páginas correspondentes?")
    ).toContain("submenus");
    expect(criterioOf("Subiu a planilha de 301 na plataforma?")).toContain("teste 5 URLs");
    expect(criterioOf("Title de SEO da Home está ok?")).toContain("30 e 60");
  });

  it("preenche os projetos antes de corrigir a grafia do template", () => {
    const fill = migration.indexOf('UPDATE "project_points"');
    const typo = migration.indexOf("replace(");
    expect(fill).toBeGreaterThan(-1);
    expect(typo).toBeGreaterThan(fill);
  });

  it("só acrescenta: nada de DROP, DELETE, RENAME ou troca de tipo", () => {
    expect(migration).not.toMatch(/\b(DROP|DELETE|TRUNCATE|RENAME|ALTER COLUMN)\b/i);
  });
});

describe("“Como verificar” no formulário do Checklist FG", () => {
  const base = { category: "SEO", title: "URL canônica.", subtitle: "" };

  it("normaliza: trim e vazio/ausente vira null", () => {
    expect(parseChecklistItem({ ...base, criterio: "  Conferir. " })).toMatchObject({
      ok: true,
      value: { criterio: "Conferir." },
    });
    expect(parseChecklistItem({ ...base, criterio: "  " })).toMatchObject({
      value: { criterio: null },
    });
    expect(parseChecklistItem(base)).toMatchObject({ value: { criterio: null } });
  });

  it("limita a 1000 caracteres", () => {
    expect(parseChecklistItem({ ...base, criterio: "a".repeat(1000) }).ok).toBe(true);
    expect(parseChecklistItem({ ...base, criterio: "a".repeat(1001) }).ok).toBe(false);
  });
});
