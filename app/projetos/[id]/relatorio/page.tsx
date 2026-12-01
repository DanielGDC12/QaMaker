import { notFound, redirect } from "next/navigation";
import { getFGUser } from "@/lib/auth-guard";
import { listReportLinks } from "@/lib/db/queries";
import { loadReport } from "@/lib/report-data";
import { parseReportQuery, parseStoredReportOptions } from "@/lib/report";
import { ReportView } from "@/components/report/ReportView";
import { ReportToolbar } from "@/components/report/ReportToolbar";
import styles from "./relatorio.module.css";

export const dynamic = "force-dynamic";

export const metadata = { title: "Relatório de QA · QA Maker" };

/**
 * Relatório de QA do projeto — SOMENTE FG. O proxy deixa o convidado
 * externo (cookie do projeto) passar para qualquer /projetos/<id>/…, então
 * a checagem aqui é obrigatória: externo volta para o board do projeto.
 */
export default async function RelatorioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const user = await getFGUser();
  if (!user) redirect(`/projetos/${id}`);

  const options = parseReportQuery(await searchParams);
  const [report, links] = await Promise.all([
    loadReport(id, options, "fg"),
    listReportLinks(id),
  ]);
  if (!report) notFound();

  return (
    <main className={styles.main}>
      <ReportToolbar
        projectId={id}
        options={options}
        links={links.map((l) => ({
          id: l.id,
          options: parseStoredReportOptions(l.options),
          createdAt: l.createdAt,
          revokedAt: l.revokedAt,
        }))}
      />
      <ReportView
        project={report.project}
        data={report.data}
        generatedAt={new Date()}
        audience="fg"
        hideChecklist={options.hideChecklist}
      />
    </main>
  );
}
