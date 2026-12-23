"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { setProjectInfoAction } from "@/app/projetos/[id]/actions";
import { ProjectInfoFields } from "./ProjectInfoFields";
import styles from "./ProjectInfoDialog.module.css";

export interface ProjectInfoValues {
  platform: string | null;
  projectType: string | null;
  storeUrl: string | null;
  taskUrl: string | null;
  figmaUrl: string | null;
  adminUrl: string | null;
}

interface Props {
  projectId: string;
  info: ProjectInfoValues;
  /** Prefixo dos ids dos campos — único por instância na página. */
  idPrefix: string;
  triggerClassName?: string;
  /** Conteúdo do botão que abre o diálogo. */
  children: React.ReactNode;
}

/**
 * Botão + diálogo "Editar dados do projeto" (plataforma, tipo e links),
 * validado por `parseProjectInfo`. FG-only. Usado no cabeçalho
 * (`ProjectLinks`) e na faixa de cadastro incompleto (`IncompleteInfoBanner`).
 */
export function ProjectInfoDialog({
  projectId,
  info,
  idPrefix,
  triggerClassName,
  children,
}: Props) {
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

  return (
    <>
      <button type="button" className={triggerClassName} onClick={open}>
        {children}
      </button>

      <dialog ref={dialogRef} className={styles.dialog}>
        <form ref={formRef} onSubmit={handleSubmit} className={styles.form}>
          <h2 className={styles.title}>Dados do projeto</h2>
          <p className={styles.sub}>Deixe um link em branco para removê-lo.</p>

          {/* key: campos não controlados recomeçam dos valores salvos quando eles
              mudam (inclusive se salvos pelo outro diálogo da página). */}
          <ProjectInfoFields
            key={JSON.stringify(info)}
            idPrefix={idPrefix}
            defaults={info}
          />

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
