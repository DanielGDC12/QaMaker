import { describe, it, expect } from "vitest";
import { splitLinks, type TextSegment } from "@/lib/linkify";

const joined = (segs: TextSegment[]) => segs.map((s) => s.value).join("");
const links = (segs: TextSegment[]) =>
  segs.filter((s): s is Extract<TextSegment, { type: "link" }> => s.type === "link");

describe("splitLinks", () => {
  it("texto sem URL vira um único trecho; vazio vira lista vazia", () => {
    expect(splitLinks("Frete não calcula no carrinho")).toEqual([
      { type: "text", value: "Frete não calcula no carrinho" },
    ]);
    expect(splitLinks("")).toEqual([]);
  });

  it("separa a URL do texto ao redor", () => {
    expect(splitLinks("Ver https://loja.com.br/produto agora")).toEqual([
      { type: "text", value: "Ver " },
      { type: "link", value: "https://loja.com.br/produto", href: "https://loja.com.br/produto" },
      { type: "text", value: " agora" },
    ]);
  });

  it("preserva as quebras de linha nos trechos de texto", () => {
    const text = "Linha 1\nhttps://a.com/x\n\nLinha 3";
    const segs = splitLinks(text);
    expect(segs).toEqual([
      { type: "text", value: "Linha 1\n" },
      { type: "link", value: "https://a.com/x", href: "https://a.com/x" },
      { type: "text", value: "\n\nLinha 3" },
    ]);
  });

  it("não perde nenhum caractere (juntar os trechos devolve o texto original)", () => {
    const samples = [
      "a https://x.com, b http://y.com/c?d=1&e=2#f.\n(https://z.com) fim",
      "https://x.com",
      "javascript:alert(1) e https://",
      "  espaços  \n\t https://x.com/a_(b) \n",
    ];
    for (const s of samples) expect(joined(splitLinks(s))).toBe(s);
  });

  it("pontuação final pertence à frase, não à URL", () => {
    expect(links(splitLinks("Veja https://x.com/a."))[0].value).toBe("https://x.com/a");
    expect(links(splitLinks("Links: https://x.com, https://y.com;"))).toMatchObject([
      { value: "https://x.com" },
      { value: "https://y.com" },
    ]);
    expect(links(splitLinks("Funciona? https://x.com/p?q=1!"))[0].value).toBe(
      "https://x.com/p?q=1"
    );
  });

  it("parêntese final só sai se estiver desbalanceado", () => {
    expect(links(splitLinks("(ver https://x.com/a)"))[0].value).toBe("https://x.com/a");
    expect(
      links(splitLinks("https://pt.wikipedia.org/wiki/Teste_(software)"))[0].value
    ).toBe("https://pt.wikipedia.org/wiki/Teste_(software)");
  });

  it("mantém query string e fragmento", () => {
    const [link] = links(splitLinks("https://x.com/p?a=1&b=2#topo"));
    expect(link.value).toBe("https://x.com/p?a=1&b=2#topo");
  });

  it("só reconhece http/https com host", () => {
    for (const t of [
      "javascript:alert(1)",
      "ftp://arquivos.com/a",
      "www.loja.com.br",
      "mailto:a@b.com",
      "https://",
      "data:text/html,<script>alert(1)</script>",
    ]) {
      expect(links(splitLinks(t))).toEqual([]);
    }
  });

  it("aceita esquema em maiúsculas e normaliza o href", () => {
    const [link] = links(splitLinks("HTTPS://Loja.COM/Produto"));
    expect(link.value).toBe("HTTPS://Loja.COM/Produto");
    expect(link.href).toBe("https://loja.com/Produto");
  });

  it("aspas e sinais de tag encerram a URL (nada vaza para o href)", () => {
    const [link] = links(splitLinks('https://x.com/"onmouseover="alert(1)'));
    expect(link.value).toBe("https://x.com/");
    const [tag] = links(splitLinks("<https://x.com/a>"));
    expect(tag.value).toBe("https://x.com/a");
  });

  it("todo href gerado é http(s)", () => {
    const segs = splitLinks("a http://a.com b https://b.com/c HTTP://C.COM");
    expect(links(segs)).toHaveLength(3);
    for (const l of links(segs)) expect(l.href).toMatch(/^https?:\/\//);
  });

  it("não reconhece URL grudada em outra palavra", () => {
    expect(links(splitLinks("xhttps://x.com"))).toEqual([]);
  });
});
