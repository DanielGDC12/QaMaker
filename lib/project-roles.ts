/**
 * Responsáveis de um projeto: um Dev e um Atendimento (usuários FG). Os dois
 * recebem os avisos do Slack do projeto. Fonte única dos papéis — UI
 * (seletores), action (`setProjectRoleAction`) e notificação.
 */

export const PROJECT_ROLES = ["dev", "atendimento"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const PROJECT_ROLE_META: Record<
  ProjectRole,
  { label: string; empty: string; column: "devEmail" | "atendimentoEmail" }
> = {
  dev: { label: "Dev", empty: "Sem dev", column: "devEmail" },
  atendimento: {
    label: "Atendimento",
    empty: "Sem atendimento",
    column: "atendimentoEmail",
  },
};

export function isProjectRole(value: unknown): value is ProjectRole {
  return (PROJECT_ROLES as readonly unknown[]).includes(value);
}

/**
 * Responsável efetivo por um ponto: o responsável pela correção; sem ele, o
 * Dev do projeto. `viaDev` = caiu no Dev por falta de responsável no ponto.
 * Fonte única do aviso de reabertura e do painel.
 */
export function effectiveAssignee(p: {
  assigneeEmail: string | null;
  devEmail: string | null;
}): { email: string | null; viaDev: boolean } {
  if (p.assigneeEmail) return { email: p.assigneeEmail, viaDev: false };
  if (p.devEmail) return { email: p.devEmail, viaDev: true };
  return { email: null, viaDev: false };
}

/**
 * Quem recebe o aviso de reabertura (ponto reprovado na validação): quem vai
 * corrigir — o responsável pela correção do ponto, ou o Dev do projeto se o
 * ponto não tiver responsável. null = ninguém para avisar.
 */
export function reopenRecipient(p: {
  assigneeEmail: string | null;
  devEmail: string | null;
}): string | null {
  return effectiveAssignee(p).email;
}

/**
 * Quem recebe um aviso do projeto: Dev e Atendimento, sem repetir (a mesma
 * pessoa nos dois papéis recebe uma DM só) e sem quem fez a ação.
 */
export function notificationRecipients(
  team: { devEmail: string | null; atendimentoEmail: string | null },
  skipEmail?: string | null
): string[] {
  const out: string[] = [];
  for (const email of [team.devEmail, team.atendimentoEmail]) {
    if (!email || email === skipEmail || out.includes(email)) continue;
    out.push(email);
  }
  return out;
}
