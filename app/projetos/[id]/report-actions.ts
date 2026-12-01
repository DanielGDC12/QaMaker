"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireFGUser } from "@/lib/auth-guard";
import { createReportLink, getProject, revokeReportLink } from "@/lib/db/queries";
import { generateShareToken } from "@/lib/external-share-token";
import { appOriginFromHeaders } from "@/lib/slack-messages";
import { parseStoredReportOptions, type ReportOptions } from "@/lib/report";

/**
 * Links públicos (somente leitura) do relatório. SOMENTE FG — nunca troque
 * por requireProjectActor: o convidado externo não gera nem revoga links.
 * Gravados em `project_report_links` (tabela própria, nunca aceita como
 * acesso ao projeto); o token bruto só existe na resposta da criação.
 */

export interface ReportLinkState {
  error?: string;
  /** URL completa, mostrada UMA única vez (o token não é recuperável). */
  url?: string;
}

export async function createReportLinkAction(
  projectId: string,
  options: ReportOptions
): Promise<ReportLinkState> {
  try {
    const user = await requireFGUser();
    if (!(await getProject(projectId))) return { error: "Projeto não encontrado." };

    const { token, tokenHash } = await generateShareToken();
    await createReportLink({
      projectId,
      tokenHash,
      // Normaliza: só as opções conhecidas, como booleanos.
      options: { ...parseStoredReportOptions(options) },
      createdBy: user.email,
    });

    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
    // Em localhost (dev) não há proxy com https — mesma regra do createShare.
    const isLocal = host.startsWith("localhost") || host.startsWith("127.0.0.1");
    const origin =
      isLocal && !h.get("x-forwarded-proto") ? `http://${host}` : appOriginFromHeaders(h);
    revalidatePath(`/projetos/${projectId}/relatorio`);
    return { url: `${origin}/r/${token}` };
  } catch {
    return { error: "Não foi possível gerar o link." };
  }
}

export async function revokeReportLinkAction(
  projectId: string,
  linkId: string
): Promise<ReportLinkState> {
  try {
    await requireFGUser();
    await revokeReportLink(projectId, linkId);
    revalidatePath(`/projetos/${projectId}/relatorio`);
    return {};
  } catch {
    return { error: "Não foi possível revogar o link." };
  }
}
