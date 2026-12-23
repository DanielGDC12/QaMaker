import { missingProjectInfo } from "@/lib/project-fields";
import { ProjectInfoDialog, type ProjectInfoValues } from "./ProjectInfoDialog";
import styles from "./IncompleteInfoBanner.module.css";

/**
 * Faixa discreta no topo do projeto quando falta plataforma ou URL da loja.
 * FG-only — a página só renderiza para FG. O botão abre "Editar dados do
 * projeto"; a faixa some quando os dois campos são preenchidos.
 */
export function IncompleteInfoBanner({
  projectId,
  info,
}: {
  projectId: string;
  info: ProjectInfoValues;
}) {
  const missing = missingProjectInfo(info);
  if (missing.length === 0) return null;

  return (
    <div className={styles.banner}>
      <ProjectInfoDialog
        projectId={projectId}
        info={info}
        idPrefix="complete-project"
        triggerClassName={styles.action}
      >
        Complete os dados do projeto
      </ProjectInfoDialog>
      <span className={styles.missing}>Falta: {missing.join(" e ")}.</span>
    </div>
  );
}
