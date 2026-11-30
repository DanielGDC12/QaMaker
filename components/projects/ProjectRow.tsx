import Link from "next/link";
import { ProgressBar, Pill } from "@/components/ui";
import { deriveProjectStatus, PROJECT_STATUS_META } from "@/lib/constants";
import type { ProjectWithProgress } from "@/lib/db/queries";
import { formatDateLong } from "@/lib/format-date";
import { platformLabel } from "@/lib/project-fields";
import styles from "./ProjectRow.module.css";

export function ProjectRow({ project }: { project: ProjectWithProgress }) {
  const status = deriveProjectStatus(project.pct);
  const meta = PROJECT_STATUS_META[status];
  const count = `${project.total} ${project.total === 1 ? "ponto" : "pontos"}`;
  const platform = platformLabel(project.platform);

  return (
    <Link href={`/projetos/${project.id}`} className={styles.row}>
      <div className={styles.info}>
        <span className={styles.nameRow}>
          <span className={styles.name}>{project.name}</span>
          {platform && <span className={styles.platform}>{platform}</span>}
        </span>
        <span className={styles.meta}>
          {count} · criado em {formatDateLong(project.createdAt)}
          {project.devName ? ` · Dev: ${project.devName}` : ""}
          {project.atendimentoName ? ` · Atendimento: ${project.atendimentoName}` : ""}
          {/* Destaque: falta quem receba os avisos e valide os pontos. */}
          {!project.devEmail && <span className={styles.missing}>Sem dev</span>}
          {!project.atendimentoEmail && (
            <span className={styles.missing}>Sem atendimento</span>
          )}
        </span>
      </div>
      <div className={styles.progress}>
        <ProgressBar value={project.pct} />
        <span className={styles.pct}>{project.pct}%</span>
      </div>
      <div className={styles.badge}>
        <Pill label={meta.label} color={meta.color} weak={meta.weak} dot={false} />
      </div>
      <svg
        className={styles.chevron}
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden
      >
        <path
          d="M9 6l6 6-6 6"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </Link>
  );
}
