import {
  getProject,
  getProjectPoints,
  getUserName,
  listProjectComments,
} from "@/lib/db/queries";
import { platformLabel, projectTypeLabel } from "@/lib/project-fields";
import { buildReport, type ReportComment, type ReportOptions } from "@/lib/report";

/**
 * Carrega e monta o relatório de um projeto (página da FG e link público).
 * Lê como FG (todos os pontos); para `audience: "public"`, `buildReport`
 * remove os dados internos. Quem chama já autorizou (requireFGUser ou
 * token de relatório válido). null = projeto não existe.
 */
export async function loadReport(
  projectId: string,
  options: ReportOptions,
  audience: "fg" | "public"
) {
  const project = await getProject(projectId);
  if (!project) return null;

  const [points, commentsByPoint, devName, atendimentoName] = await Promise.all([
    // Só o `type` do ator é usado: "fg" = todos os pontos do projeto.
    getProjectPoints(projectId, { type: "fg", email: "relatorio" }),
    listProjectComments(projectId),
    project.devEmail ? getUserName(project.devEmail) : null,
    project.atendimentoEmail ? getUserName(project.atendimentoEmail) : null,
  ]);

  const comments = new Map<string, ReportComment[]>();
  for (const [pointId, list] of commentsByPoint) {
    comments.set(
      pointId,
      list.map((c) => ({ id: c.id, body: c.body, createdAt: c.createdAt, authorName: c.authorName }))
    );
  }

  return {
    project: {
      name: project.name,
      platform: platformLabel(project.platform),
      projectType: projectTypeLabel(project.projectType),
      devName,
      atendimentoName,
    },
    data: buildReport(points, comments, options, audience),
  };
}
