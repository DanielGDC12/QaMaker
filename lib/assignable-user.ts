import { userExists } from "@/lib/db/queries";
import { isAssignableUser } from "@/lib/hidden-users";

/**
 * Valida um e-mail escolhido num seletor de pessoa (Dev, Atendimento,
 * responsável pela correção): vazio = ninguém (null); senão precisa ser um
 * usuário FG existente e atribuível (fora de HIDDEN_USER_EMAILS). Os
 * seletores só oferecem esses, mas o servidor sempre reconfere.
 */
export async function parseAssignableUser(
  raw: unknown
): Promise<{ ok: true; value: string | null } | { ok: false }> {
  const email = typeof raw === "string" ? raw.trim() : "";
  if (!email) return { ok: true, value: null };
  if (!isAssignableUser(email) || !(await userExists(email))) return { ok: false };
  return { ok: true, value: email };
}
