/**
 * Contas da tabela `users` que não são pessoas e não devem ser oferecidas
 * como responsável de projeto.
 *
 * `smoke.test@agenciafg.com.br` ("Smoke Test"): primeira linha da tabela,
 * criada em 24/06/2026 durante o teste de fumaça do setup inicial (antes de
 * qualquer login real; sem avatar). Não tem projetos, pontos, comentários,
 * acessos nem tokens. Fica no banco — só sai do seletor.
 */
export const HIDDEN_USER_EMAILS: readonly string[] = [
  "smoke.test@agenciafg.com.br",
];

/** true se o usuário pode aparecer no seletor de responsável. */
export function isAssignableUser(email: string): boolean {
  return !HIDDEN_USER_EMAILS.includes(email.trim().toLowerCase());
}
