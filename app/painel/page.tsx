import Link from "next/link";
import { getDashboardData } from "@/lib/db/queries";
import {
  averageCompletion,
  daysBetween,
  formatDays,
  isStale,
  latestDate,
  parseStaleDays,
  STALE_DAY_OPTIONS,
  viaDevLabel,
} from "@/lib/dashboard";
import { formatDateLong } from "@/lib/format-date";
import styles from "./painel.module.css";

export const metadata = { title: "Painel · QA Maker" };
export const dynamic = "force-dynamic";

/** Barra horizontal proporcional ao maior valor da tabela. */
function Bar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.max(4, Math.round((value / max) * 100)) : 0;
  return (
    <span className={styles.bar} aria-hidden>
      <span style={{ width: `${pct}%` }} />
    </span>
  );
}

/**
 * Painel geral (FG): onde estão os pontos abertos, quais projetos pararam,
 * quanto tempo leva até 100% e quais páginas concentram pontos. Server
 * Component — os agregados vêm de `getDashboardData` (poucas consultas).
 */
export default async function PainelPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const days = parseStaleDays((await searchParams).dias);
  const now = new Date();
  const { projects, openByAssignee, byCategory } = await getDashboardData();

  const withActivity = projects.map((p) => ({
    ...p,
    lastActivity: latestDate(p.createdAt, p.lastPointUpdate, p.lastComment, p.lastEvent),
  }));
  const stale = withActivity
    .filter((p) => isStale(p, now, days))
    .sort((a, b) => a.lastActivity.getTime() - b.lastActivity.getTime());
  const openProjects = withActivity
    .filter((p) => p.open > 0)
    .sort((a, b) => b.open - a.open);
  const totalOpen = openProjects.reduce((s, p) => s + p.open, 0);
  const completion = averageCompletion(projects);
  const completed = projects.filter((p) => p.total > 0 && p.pct >= 100).length;

  const maxAssignee = Math.max(0, ...openByAssignee.map((r) => r.open));
  const maxProject = Math.max(0, ...openProjects.map((p) => p.open));
  const maxCategory = Math.max(0, ...byCategory.map((c) => c.total));

  return (
    <main className={styles.main}>
      <div className={styles.head}>
        <div>
          <p className={styles.eyebrow}>Visão geral</p>
          <h1 className={styles.title}>Painel</h1>
        </div>
      </div>

      {/* ── Indicadores ─────────────────────────────────────── */}
      <section className={styles.kpis} aria-label="Indicadores">
        <div className={styles.kpi}>
          <span className={styles.kpiValue}>{totalOpen}</span>
          <span className={styles.kpiLabel}>pontos abertos em {openProjects.length} projetos</span>
        </div>
        <div className={styles.kpi}>
          <span className={`${styles.kpiValue} ${stale.length ? styles.kpiWarn : ""}`}>
            {stale.length}
          </span>
          <span className={styles.kpiLabel}>projetos parados há {days}+ dias</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiValue}>
            {completion.avgDays === null ? "—" : formatDays(completion.avgDays)}
          </span>
          <span className={styles.kpiLabel}>
            tempo médio até 100% ({completion.count}{" "}
            {completion.count === 1 ? "projeto" : "projetos"}
            {completion.approximated > 0 && `, ${completion.approximated} aprox.`})
          </span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiValue}>{completed}</span>
          <span className={styles.kpiLabel}>de {projects.length} projetos concluídos</span>
        </div>
      </section>

      <div className={styles.grid}>
        {/* ── Abertos por responsável ───────────────────────── */}
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Pontos abertos por responsável</h2>
          {openByAssignee.length === 0 ? (
            <p className={styles.empty}>Nenhum ponto aberto.</p>
          ) : (
            <table className={styles.table}>
              <tbody>
                {openByAssignee.map((r) => (
                  <tr key={r.email ?? "nenhum"}>
                    <th scope="row" className={r.email ? "" : styles.muted}>
                      {r.name ?? (r.email ? r.email.split("@")[0] : "Sem responsável")}
                      {viaDevLabel(r) && (
                        <span
                          className={styles.sub}
                          title="Pontos sem responsável pela correção contam para o Dev do projeto"
                        >
                          {viaDevLabel(r)}
                        </span>
                      )}
                    </th>
                    <td className={styles.barCell}>
                      <Bar value={r.open} max={maxAssignee} />
                    </td>
                    <td className={styles.num}>{r.open}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* ── Abertos por projeto ───────────────────────────── */}
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Pontos abertos por projeto</h2>
          {openProjects.length === 0 ? (
            <p className={styles.empty}>Nenhum ponto aberto.</p>
          ) : (
            <table className={styles.table}>
              <tbody>
                {openProjects.map((p) => (
                  <tr key={p.id}>
                    <th scope="row">
                      <Link href={`/projetos/${p.id}`}>{p.name}</Link>
                      <span className={styles.sub}>
                        {p.pct}% auditado{p.devName ? ` · Dev: ${p.devName}` : ""}
                      </span>
                    </th>
                    <td className={styles.barCell}>
                      <Bar value={p.open} max={maxProject} />
                    </td>
                    <td className={styles.num}>{p.open}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* ── Projetos parados ──────────────────────────────── */}
        <section className={styles.card}>
          <div className={styles.cardHead}>
            <h2 className={styles.cardTitle}>Projetos parados</h2>
            <nav className={styles.days} aria-label="Sem atualização há">
              {STALE_DAY_OPTIONS.map((d) => (
                <Link
                  key={d}
                  href={d === 7 ? "/painel" : `/painel?dias=${d}`}
                  aria-current={d === days ? "page" : undefined}
                  className={d === days ? styles.dayActive : styles.day}
                >
                  {d} dias
                </Link>
              ))}
            </nav>
          </div>
          <p className={styles.cardSub}>
            Não concluídos e sem nenhuma atividade (ponto, comentário ou histórico) há {days}+ dias.
          </p>
          {stale.length === 0 ? (
            <p className={styles.empty}>Nenhum projeto parado. 🎉</p>
          ) : (
            <table className={styles.table}>
              <tbody>
                {stale.map((p) => (
                  <tr key={p.id}>
                    <th scope="row">
                      <Link href={`/projetos/${p.id}`}>{p.name}</Link>
                      <span className={styles.sub}>
                        última atividade em {formatDateLong(p.lastActivity)} · {p.pct}% auditado
                      </span>
                    </th>
                    <td className={`${styles.num} ${styles.warn}`}>
                      {daysBetween(p.lastActivity, now)} dias
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* ── Páginas com mais pontos ──────────────────────── */}
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Páginas com mais pontos</h2>
          {byCategory.length === 0 ? (
            <p className={styles.empty}>Nenhum ponto ainda.</p>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th />
                  <th />
                  <th className={styles.num}>Total</th>
                  <th className={styles.num}>Abertos</th>
                </tr>
              </thead>
              <tbody>
                {byCategory.map((c) => (
                  <tr key={c.category}>
                    <th scope="row">{c.category}</th>
                    <td className={styles.barCell}>
                      <Bar value={c.total} max={maxCategory} />
                    </td>
                    <td className={styles.num}>{c.total}</td>
                    <td className={styles.num}>{c.open}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </main>
  );
}
