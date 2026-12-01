import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getReportLinkByTokenHash } from "@/lib/db/queries";
import { sha256Hex } from "@/lib/external-share-token";
import { loadReport } from "@/lib/report-data";
import { parseStoredReportOptions } from "@/lib/report";
import { ReportView } from "@/components/report/ReportView";
import styles from "./publico.module.css";

export const dynamic = "force-dynamic";

// Link privado: fora dos buscadores e sem vazar o token por Referer.
export const metadata: Metadata = {
  title: "Relatório de QA · Agência FG",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * Relatório público (somente leitura) via link tokenizado. Sem login: o
 * `proxy.ts` libera /r/. O token é reconferido no banco a CADA acesso
 * (revogado = 404) e só abre o relatório — nunca o projeto, que usa outra
 * tabela (project_shares). Dados internos da FG ficam de fora
 * (`audience: "public"`); as opções são as gravadas no link.
 */
export default async function RelatorioPublicoPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!token || token.length > 200) notFound();

  const link = await getReportLinkByTokenHash(await sha256Hex(token));
  if (!link) notFound();

  const options = parseStoredReportOptions(link.options);
  const report = await loadReport(link.projectId, options, "public");
  if (!report) notFound();

  return (
    <main className={styles.main}>
      <ReportView
        project={report.project}
        data={report.data}
        generatedAt={new Date()}
        audience="public"
        hideChecklist={options.hideChecklist}
      />
    </main>
  );
}
