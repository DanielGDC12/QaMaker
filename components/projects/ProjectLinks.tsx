"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { setProjectInfoAction } from "@/app/projetos/[id]/actions";
import {
  platformLabel,
  projectTypeLabel,
  type ProjectLinkKey,
} from "@/lib/project-fields";
import { ProjectInfoFields } from "./ProjectInfoFields";
import styles from "./ProjectLinks.module.css";

interface Props {
  projectId: string;
  info: {
    platform: string | null;
    projectType: string | null;
    storeUrl: string | null;
    taskUrl: string | null;
    figmaUrl: string | null;
    adminUrl: string | null;
  };
}

const icon = (d: string) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d={d} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const LINKS: { key: ProjectLinkKey; label: string; icon: React.ReactNode }[] = [
  // vitrine
  { key: "storeUrl", label: "Loja", icon: icon("M4 9l1.5-5h13L20 9M4 9h16M4 9v11h16V9M9 20v-6h6v6") },
  // elo de corrente (link genérico — vale para qualquer gestor de tarefas)
  {
    key: "taskUrl",
    label: "Tarefa",
    icon: icon("M10 13a5 5 0 007.07 0l3-3a5 5 0 00-7.07-7.07l-1.5 1.5M14 11a5 5 0 00-7.07 0l-3 3a5 5 0 007.07 7.07l1.5-1.5"),
  },
  { key: "figmaUrl", label: "Figma", icon: icon("M3 3h18v18H3zM3 9h18M9 21V9") },
  { key: "adminUrl", label: "Admin", icon: icon("M12 3l8 4v5c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V7l8-4z") },
];

const ExternalIcon = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Plataforma e links do projeto (loja, tarefa, Figma, Admin). FG-only — a
 * página só renderiza este componente para FG. Edição num único diálogo
 * ("Editar dados do projeto"), validada por `parseProjectInfo`.
 */
export function ProjectLinks({ projectId, info }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open() {
    formRef.current?.reset(); // volta aos valores salvos
    setError(null);
    dialogRef.current?.showModal();
  }
  function close() {
    dialogRef.current?.close();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const fd = new FormData(e.currentTarget);
      const field = (k: string) => String(fd.get(k) ?? "");
      const res = await setProjectInfoAction(projectId, {
        platform: field("platform"),
        projectType: field("projectType"),
        storeUrl: field("storeUrl"),
        taskUrl: field("taskUrl"),
        figmaUrl: field("figmaUrl"),
        adminUrl: field("adminUrl"),
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      close();
    } catch {
      setError("Não foi possível salvar os dados do projeto.");
    } finally {
      setPending(false);
    }
  }

  // Fecha ao clicar no backdrop.
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const onClick = (ev: MouseEvent) => {
      if (ev.target === dlg && !pending) dlg.close();
    };
    dlg.addEventListener("click", onClick);
    return () => dlg.removeEventListener("click", onClick);
  }, [pending]);

  const platform = platformLabel(info.platform);
  const projectType = projectTypeLabel(info.projectType);
  const filled = LINKS.filter((l) => info[l.key]);

  return (
    <>
      <div className={styles.row}>
        {platform && <span className={styles.platform}>{platform}</span>}
        {projectType && <span className={styles.platform}>{projectType}</span>}
        {filled.map((l) => (
          <a
            key={l.key}
            href={info[l.key]!}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
            title={info[l.key]!}
          >
            {l.icon}
            {l.label}
            {ExternalIcon}
          </a>
        ))}
        <button type="button" className={styles.edit} onClick={open}>
          {platform || projectType || filled.length > 0
            ? "Editar dados do projeto"
            : "Adicionar plataforma e links"}
        </button>
      </div>

      <dialog ref={dialogRef} className={styles.dialog}>
        <form ref={formRef} onSubmit={handleSubmit} className={styles.form}>
          <h2 className={styles.title}>Dados do projeto</h2>
          <p className={styles.sub}>Deixe um link em branco para removê-lo.</p>

          <ProjectInfoFields idPrefix="edit-project" defaults={info} />

          {error && <p className={styles.err}>{error}</p>}

          <div className={styles.actions}>
            <Button type="button" variant="ghost" onClick={close} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Salvando…" : "Salvar"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
