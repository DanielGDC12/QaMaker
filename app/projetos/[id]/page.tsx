import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  getProject,
  getProjectPoints,
  listSharesForProject,
  listUsers,
} from "@/lib/db/queries";
import { requireProjectActor, getFGUser, type Actor } from "@/lib/auth-guard";
import { PointsBoard } from "@/components/points/PointsBoard";
import { AddPointButton } from "@/components/points/AddPointButton";
import { ProjectMenu } from "@/components/projects/ProjectMenu";
import { ProjectRoleSelect } from "@/components/projects/ProjectRoleSelect";
import { IncompleteInfoBanner } from "@/components/projects/IncompleteInfoBanner";
import { ProjectLinks } from "@/components/projects/ProjectLinks";
import { ShareManagementPanel } from "@/components/shares/ShareManagementPanel";
import { parsePointFilters } from "@/lib/point-filters";
import styles from "./detalhe.module.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const project = await getProject(id);
  return { title: project ? `${project.name} · QA Maker` : "Projeto · QA Maker" };
}

/** Primeiro valor de um search param (pode vir repetido na URL). */
function firstParam(value: string | string[] | undefined): string | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

export default async function ProjetoDetalhePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  // ?view=lista|kanban e ?ponto=<id> — o board valida (ponto invisível ao
  // ator é ignorado, pois `points` já vem filtrado por ator).
  const rawView = firstParam(query.view);
  const initialView =
    rawView === "lista" || rawView === "kanban" ? rawView : null;
  const initialPointId = firstParam(query.ponto);

  // Resolve o ator (FG ou externo). Sessão externa revogada/expirada no meio
  // do caminho cai aqui → mensagem de link inválido.
  let actor: Actor;
  try {
    actor = await requireProjectActor(id);
  } catch {
    redirect("/acesso-restrito?motivo=link");
  }

  const project = await getProject(id);
  if (!project) notFound();

  const isFG = actor.type === "fg";
  // Filtros da URL (?status=&resp=&prioridade=…); os FG-only são descartados
  // para o externo.
  const initialFilters = parsePointFilters(query, actor.type);
  const points = await getProjectPoints(id, actor);
  const shares = isFG ? await listSharesForProject(id) : [];
  const users = isFG ? await listUsers() : [];

  // Dados do cadastro (FG-only), usados no cabeçalho e na faixa de pendência.
  const info = {
    platform: project.platform,
    projectType: project.projectType,
    storeUrl: project.storeUrl,
    taskUrl: project.taskUrl,
    figmaUrl: project.figmaUrl,
    adminUrl: project.adminUrl,
  };

  // Identidade do visitante para atribuir/apagar comentários (autor).
  const fgUser = isFG ? await getFGUser() : null;
  const viewer =
    actor.type === "fg"
      ? {
          id: actor.email,
          name: fgUser?.name ?? actor.email,
          avatar: fgUser?.image ?? null,
          isExternal: false,
        }
      : {
          id: actor.shareId,
          name: actor.displayName,
          avatar: null,
          isExternal: true,
        };

  return (
    <main className={styles.main}>
      {isFG && (
        <nav className={styles.crumb} aria-label="Trilha de navegação">
          <Link href="/projetos" className={styles.crumbLink}>
            Projetos
          </Link>
          <span className={styles.crumbSep} aria-hidden>
            /
          </span>
          <span className={styles.crumbCurrent}>{project.name}</span>
        </nav>
      )}

      {isFG && <IncompleteInfoBanner projectId={project.id} info={info} />}

      <div className={styles.titleRow}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>{project.name}</h1>
          {isFG && <ProjectLinks projectId={project.id} info={info} />}
        </div>
        <div className={styles.actions}>
          {isFG && (
            <ProjectRoleSelect
              projectId={project.id}
              role="dev"
              value={project.devEmail}
              users={users}
            />
          )}
          {isFG && (
            <ProjectRoleSelect
              projectId={project.id}
              role="atendimento"
              value={project.atendimentoEmail}
              users={users}
            />
          )}
          {isFG && (
            <ShareManagementPanel projectId={project.id} shares={shares} />
          )}
          <AddPointButton projectId={project.id} showFigma={isFG} users={users} />
          {isFG && (
            <ProjectMenu projectId={project.id} projectName={project.name} />
          )}
        </div>
      </div>

      {points.length === 0 ? (
        <p className={styles.empty}>
          {isFG
            ? "Este projeto ainda não tem pontos de QA. Use “Novo ponto” para adicionar o primeiro, escolhendo a página de QA."
            : "Ainda não há pontos de QA registrados. Use “Novo ponto” para adicionar o primeiro, escolhendo a página."}
        </p>
      ) : (
        <PointsBoard
          projectId={project.id}
          initialPoints={points}
          viewerType={actor.type}
          currentShareId={actor.type === "external" ? actor.shareId : null}
          viewer={viewer}
          initialView={initialView}
          initialPointId={initialPointId}
          initialFilters={initialFilters}
          users={users}
        />
      )}
    </main>
  );
}
