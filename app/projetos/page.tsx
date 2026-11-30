import Link from "next/link";
import { redirect } from "next/navigation";
import {
  listChecklistTemplate,
  listProjectsWithProgress,
  listUsers,
} from "@/lib/db/queries";
import { getFGUser } from "@/lib/auth-guard";
import { ProjectRow } from "@/components/projects/ProjectRow";
import { NewProjectButton } from "@/components/projects/NewProjectButton";
import { ProjectFilters } from "@/components/projects/ProjectFilters";
import { deriveProjectStatus, PROJECT_STATUS_META, type ProjectStatus } from "@/lib/constants";
import {
  matchesProjectFilters,
  parseProjectFilters,
  projectListHref,
} from "@/lib/project-filters";
import styles from "./projetos.module.css";

export const metadata = { title: "Projetos · QA Maker" };

// Sempre renderiza com dados frescos (lista muda a cada auditoria).
export const dynamic = "force-dynamic";

const TABS: { key: ProjectStatus | "todos"; label: string }[] = [
  { key: "todos", label: "Todos" },
  { key: "a_iniciar", label: PROJECT_STATUS_META.a_iniciar.label },
  { key: "em_revisao", label: PROJECT_STATUS_META.em_revisao.label },
  { key: "concluido", label: PROJECT_STATUS_META.concluido.label },
];

export default async function ProjetosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Lista é FG-only (o proxy já bloqueia, isto é a 2ª camada). O ator externo
  // nunca chega aqui — só tem acesso ao detalhe do próprio projeto.
  const user = await getFGUser();
  if (!user) redirect("/login");

  const query = await searchParams;
  const status = typeof query.status === "string" ? query.status : undefined;
  const activeTab = TABS.some((t) => t.key === status) ? (status as ProjectStatus | "todos") : "todos";
  // Busca por nome + pessoa (Dev ou Atendimento) + plataforma, combináveis
  // com as abas de status. Tudo na URL.
  const filters = parseProjectFilters(query);

  const [allProjects, users, template] = await Promise.all([
    listProjectsWithProgress(),
    listUsers(),
    listChecklistTemplate(),
  ]);
  // Só o escopo de cada item — prévia de quantos serão copiados no modal.
  const templateScopes = template.map((t) => ({
    platforms: t.platforms,
    projectTypes: t.projectTypes,
  }));
  const withStatus = allProjects.map((p) => ({ ...p, status: deriveProjectStatus(p.pct) }));
  // Os contadores das abas respeitam a busca e os filtros.
  const filtered = withStatus.filter((p) => matchesProjectFilters(p, filters));
  const projects =
    activeTab === "todos" ? filtered : filtered.filter((p) => p.status === activeTab);
  const hrefState = { ...filters, status: activeTab };

  return (
    <main className={styles.main}>
      <div className={styles.head}>
        <div>
          <p className={styles.eyebrow}>Auditorias de QA</p>
          <h1 className={styles.title}>Projetos</h1>
        </div>
        <div className={styles.headActions}>
          <NewProjectButton users={users} templateScopes={templateScopes} />
        </div>
      </div>

      {allProjects.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyMark} aria-hidden>
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
          </span>
          <h2 className={styles.emptyTitle}>Nenhum projeto ainda</h2>
          <p className={styles.emptyText}>
            Crie o primeiro projeto para começar uma auditoria. Depois é só
            adicionar os pontos de QA de cada página.
          </p>
          <NewProjectButton users={users} templateScopes={templateScopes} />
        </div>
      ) : (
        <>
          <ProjectFilters filters={filters} status={activeTab} users={users} />

          <div className={styles.tabs} role="tablist">
            {TABS.map((tab) => {
              const count =
                tab.key === "todos"
                  ? filtered.length
                  : filtered.filter((p) => p.status === tab.key).length;
              const isActive = tab.key === activeTab;
              return (
                <Link
                  key={tab.key}
                  href={projectListHref(hrefState, { status: tab.key })}
                  role="tab"
                  aria-selected={isActive}
                  className={isActive ? `${styles.tab} ${styles.tabActive}` : styles.tab}
                >
                  {tab.label}
                  <span className={styles.tabCount}>{count}</span>
                </Link>
              );
            })}
          </div>

          {projects.length === 0 ? (
            <div className={styles.emptyFiltered}>
              Nenhum projeto com esses filtros.
            </div>
          ) : (
            <ul className={styles.list}>
              {projects.map((p) => (
                <li key={p.id}>
                  <ProjectRow project={p} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
