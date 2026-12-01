/**
 * Caminhos acessíveis sem login (usado pelo `proxy.ts`, que roda no Edge —
 * mantenha este módulo sem dependências de Node/banco).
 * - /login, /acesso-restrito: telas de entrada/erro;
 * - /acesso/<token>: redenção do link do convidado externo (vira cookie);
 * - /r/<token>: relatório público somente leitura (token conferido na página).
 */
const PUBLIC_PATHS = ["/login", "/acesso-restrito"];
const PUBLIC_PREFIXES = ["/acesso/", "/r/"];

/** `pathname` sem querystring (como em `req.nextUrl.pathname`). */
export function isPublicPath(pathname: string): boolean {
  return (
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ||
    // prefixo + algo (o token); "/r/" sozinho não é público
    PUBLIC_PREFIXES.some((p) => pathname.startsWith(p) && pathname.length > p.length)
  );
}
