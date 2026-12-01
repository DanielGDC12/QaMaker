import Image from "next/image";
import { LinkifiedText } from "@/components/ui/LinkifiedText";
import { DeviceBadge, PriorityBadge } from "@/components/points/TriageBadges";
import { excludedCountLabel, POINT_STATUS_META } from "@/lib/constants";
import { formatDateLong, formatDateTime } from "@/lib/format-date";
import { isVideoUrl } from "@/lib/media";
import type { ReportData, ReportGroup, ReportPoint } from "@/lib/report";
import styles from "./ReportView.module.css";

interface Props {
  project: {
    name: string;
    platform: string | null;
    projectType: string | null;
    devName: string | null;
    atendimentoName: string | null;
  };
  data: ReportData;
  generatedAt: Date;
  /** Público: sem dados internos da FG (já limpos em `buildReport`). */
  audience: "fg" | "public";
  hideChecklist: boolean;
}

/**
 * Relatório de QA — somente leitura, pronto para "Salvar como PDF" (ver
 * @media print no CSS). Server Component: nada vai para o cliente além do
 * HTML. Usado pela página da FG e pelo link público (/r/[token]).
 */
export function ReportView({ project, data, generatedAt, audience, hideChecklist }: Props) {
  const { progress } = data;
  const meta = [
    project.platform,
    project.projectType,
    project.devName && `Dev: ${project.devName}`,
    project.atendimentoName && `Atendimento: ${project.atendimentoName}`,
  ].filter(Boolean);

  return (
    <article className={styles.report}>
      <header className={styles.head}>
        <Image src="/logo.png" alt="QA Maker · Agência FG" width={1693} height={929} className={styles.logo} priority />
        <div className={styles.headText}>
          <p className={styles.eyebrow}>Relatório de QA</p>
          <h1 className={styles.title}>{project.name}</h1>
          <p className={styles.meta}>
            Gerado em {formatDateLong(generatedAt)}
            {meta.length > 0 && ` · ${meta.join(" · ")}`}
          </p>
        </div>
      </header>

      {/* ── Resumo ─────────────────────────────────────────── */}
      <section className={styles.summary} aria-label="Resumo">
        <div className={styles.progress}>
          <span className={styles.pct}>{progress.pct}%</span>
          <span className={styles.pctLabel}>
            auditado · {progress.done} de {progress.total} pontos
            {progress.excluded > 0 && ` · ${excludedCountLabel(progress.excluded)}`}
            {hideChecklist && " · sem os itens do Checklist FG"}
          </span>
          <div className={styles.bar} aria-hidden>
            <span style={{ width: `${progress.pct}%` }} />
          </div>
        </div>

        <div className={styles.totals}>
          <table className={styles.table}>
            <caption>Por status</caption>
            <tbody>
              {data.statusTotals
                .filter((s) => s.count > 0)
                .map((s) => (
                  <tr key={s.status}>
                    <th scope="row">
                      <span className={styles.dot} style={{ background: POINT_STATUS_META[s.status].color }} />
                      {POINT_STATUS_META[s.status].label}
                    </th>
                    <td>{s.count}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <table className={styles.table}>
            <caption>Por página</caption>
            <thead>
              <tr>
                <th />
                <th scope="col">Total</th>
                <th scope="col">Abertos</th>
              </tr>
            </thead>
            <tbody>
              {data.categoryTotals.map((c) => (
                <tr key={c.category}>
                  <th scope="row">{c.category}</th>
                  <td>{c.total}</td>
                  <td>{c.open}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Pontos ─────────────────────────────────────────── */}
      {data.count === 0 ? (
        <p className={styles.empty}>Nenhum ponto neste relatório.</p>
      ) : (
        <Groups groups={data.groups} audience={audience} />
      )}

      {data.outOfScope.length > 0 && (
        <section className={styles.scope}>
          <h2 className={styles.scopeTitle}>Fora do escopo</h2>
          <p className={styles.scopeSub}>
            Pedidos que não estavam no layout aprovado (Figma inicial).
          </p>
          <Groups groups={data.outOfScope} audience={audience} />
        </section>
      )}

      <footer className={styles.footer}>QA Maker · Agência FG</footer>
    </article>
  );
}

function Groups({ groups, audience }: { groups: ReportGroup[]; audience: "fg" | "public" }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.category} className={styles.group}>
          <h2 className={styles.groupTitle}>
            {g.category} <span>{g.points.length}</span>
          </h2>
          {g.points.map((p) => (
            <PointItem key={p.id} point={p} audience={audience} />
          ))}
        </section>
      ))}
    </>
  );
}

function PointItem({ point: p, audience }: { point: ReportPoint; audience: "fg" | "public" }) {
  const status = POINT_STATUS_META[p.status];
  return (
    <div className={styles.point}>
      <div className={styles.pointHead}>
        <span className={styles.num}>#{String(p.number).padStart(2, "0")}</span>
        <h3 className={styles.pointTitle}>{p.title}</h3>
        <span className={styles.status} style={{ color: status.color, background: status.weak }}>
          {status.label}
        </span>
      </div>
      <div className={styles.badges}>
        {p.isDefault && <span className={styles.tag}>Checklist FG</span>}
        {audience === "fg" && p.createdByIsExternal && <span className={styles.tag}>Qa Cliente</span>}
        <PriorityBadge value={p.priority} />
        <DeviceBadge value={p.device} />
        {/* Dado interno: só na tela da FG — fora do link público e do PDF. */}
        {audience === "fg" && p.reopenCount > 0 && (
          <span className={styles.tag} data-print-hide>
            Reaberto {p.reopenCount}×
          </span>
        )}
        {audience === "fg" && p.assigneeName && (
          <span className={styles.assignee}>Correção: {p.assigneeName}</span>
        )}
      </div>

      {p.subtitle && (
        <p className={styles.desc}>
          <LinkifiedText text={p.subtitle} />
        </p>
      )}

      {p.errorImageUrl &&
        (isVideoUrl(p.errorImageUrl) ? (
          <a href={p.errorImageUrl} target="_blank" rel="noopener noreferrer" className={styles.video}>
            ▶ Gravação do erro (abrir vídeo)
          </a>
        ) : (
          <a href={p.errorImageUrl} target="_blank" rel="noopener noreferrer" className={styles.shot}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.errorImageUrl} alt={`Print do ponto #${p.number}`} />
          </a>
        ))}

      {p.comments.length > 0 && (
        <ul className={styles.comments}>
          {p.comments.map((c) => (
            <li key={c.id}>
              <span className={styles.commentHead}>
                <strong>{c.authorName}</strong> · {formatDateTime(c.createdAt)}
              </span>
              <span className={styles.commentBody}>
                <LinkifiedText text={c.body} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
