/**
 * Trilha de auditoria exibida no card/lista/modal de um ponto.
 *
 * Criar um ponto NÃO é atualizá-lo: as rotas de criação deixam
 * `updated_by` nulo, e `wasUpdated` (calculado em `getProjectPoints`) diz se
 * houve alguma alteração depois. Pontos legados do checklist gravavam o
 * criador do projeto como `updated_by`; esses são reconhecidos por
 * `updated_at` igual ao `created_at` do projeto (mesmo `db.batch`).
 */

export interface PointAuditSource {
  isDefault: boolean;
  wasUpdated: boolean;
  createdByName: string | null;
  createdByAvatarUrl: string | null;
  updatedByName: string | null;
  updatedByAvatarUrl: string | null;
  updatedAt: Date | string;
}

export interface PointAuditLine {
  verb: "Atualizado por" | "Criado por";
  name: string;
  avatarUrl: string | null;
  at: Date | string;
}

/**
 * - alterado → "Atualizado por {quem alterou}";
 * - nunca alterado, criado à mão (UI/extensão/cliente) → "Criado por {autor}";
 * - nunca alterado, do checklist padrão → nada (seria sempre o criador do
 *   projeto em dezenas de cards, sem informação útil).
 * Sem `updated_at` próprio de criação, a data exibida é o `updated_at`, que
 * num ponto nunca alterado é o momento da criação.
 */
export function pointAuditLine(p: PointAuditSource): PointAuditLine | null {
  if (p.wasUpdated && p.updatedByName) {
    return {
      verb: "Atualizado por",
      name: p.updatedByName,
      avatarUrl: p.updatedByAvatarUrl,
      at: p.updatedAt,
    };
  }
  if (!p.wasUpdated && !p.isDefault && p.createdByName) {
    return {
      verb: "Criado por",
      name: p.createdByName,
      avatarUrl: p.createdByAvatarUrl,
      at: p.updatedAt,
    };
  }
  return null;
}

/**
 * Nome de exibição de um ator (campo polimórfico: e-mail FG ou share.id).
 * Ordem: nome do share (externo) → `users.name` (FG) → parte local do
 * e-mail → "Convidado" (share que não existe mais).
 */
export function actorDisplayName(
  actorId: string | null,
  shareName: string | null,
  userName: string | null
): string | null {
  if (!actorId) return null;
  if (shareName) return shareName;
  if (userName?.trim()) return userName.trim();
  return actorId.includes("@") ? actorId.split("@")[0] : "Convidado";
}
