"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireFGUser } from "@/lib/auth-guard";
import { createProject as createProjectRow } from "@/lib/db/queries";
import { parseProjectInfo } from "@/lib/project-fields";
import { parseAssignableUser } from "@/lib/assignable-user";

export interface CreateProjectState {
  error?: string;
}

/**
 * Cria um projeto já com uma cópia do Checklist FG (template editável na aba
 * /checklist) e, opcionalmente, plataforma, links (loja, Runrun, Figma,
 * Admin) e responsáveis (Dev e Atendimento). Pontos extras são adicionados
 * na página do projeto. Verifica sessão + domínio (defesa em profundidade
 * além do proxy).
 */
export async function createProject(
  _prev: CreateProjectState,
  formData: FormData
): Promise<CreateProjectState> {
  const user = await requireFGUser();
  const field = (key: string) => String(formData.get(key) ?? "");

  const name = field("name").trim();
  if (!name) return { error: "Informe o nome da loja." };
  if (name.length > 120)
    return { error: "Nome muito longo (máximo 120 caracteres)." };

  const info = parseProjectInfo({
    platform: field("platform"),
    projectType: field("projectType"),
    storeUrl: field("storeUrl"),
    runrunUrl: field("runrunUrl"),
    figmaUrl: field("figmaUrl"),
    adminUrl: field("adminUrl"),
  });
  if (!info.ok) return { error: info.error };

  const dev = await parseAssignableUser(field("devEmail"));
  if (!dev.ok) return { error: "Dev inválido." };
  const atendimento = await parseAssignableUser(field("atendimentoEmail"));
  if (!atendimento.ok) return { error: "Atendimento inválido." };

  const id = await createProjectRow(name, user.email, {
    ...info.value,
    devEmail: dev.value,
    atendimentoEmail: atendimento.value,
  });

  revalidatePath("/projetos");
  redirect(`/projetos/${id}`);
}
