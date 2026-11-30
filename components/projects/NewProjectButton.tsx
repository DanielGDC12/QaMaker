"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui";
import { createProject, type CreateProjectState } from "@/app/projetos/actions";
import { ProjectInfoFields } from "./ProjectInfoFields";
import styles from "./NewProjectButton.module.css";

const initialState: CreateProjectState = {};

/** Botão + modal de criação. `users`: pessoas FG para Dev/Atendimento. */
export function NewProjectButton({
  users,
  templateScopes,
}: {
  users: { email: string; name: string }[];
  /** Escopo (plataformas/tipos) de cada item do Checklist FG — prévia da cópia. */
  templateScopes: { platforms: string[]; projectTypes: string[] }[];
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, formAction, pending] = useActionState(
    createProject,
    initialState
  );

  function open() {
    dialogRef.current?.showModal();
    // foco no input após abrir
    requestAnimationFrame(() => inputRef.current?.focus());
  }
  function close() {
    dialogRef.current?.close();
  }

  // Fecha ao clicar no backdrop.
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const onClick = (e: MouseEvent) => {
      if (e.target === dlg) dlg.close();
    };
    dlg.addEventListener("click", onClick);
    return () => dlg.removeEventListener("click", onClick);
  }, []);

  return (
    <>
      <Button variant="primary" onClick={open}>
        Novo projeto
      </Button>

      <dialog ref={dialogRef} className={styles.dialog}>
        <form action={formAction} className={styles.form}>
          <h2 className={styles.title}>Novo projeto</h2>
          <p className={styles.sub}>
            O projeto já nasce com os itens do Checklist FG. Pontos extras você
            adiciona depois, na página do projeto.
          </p>

          <label className={styles.label} htmlFor="project-name">
            Nome da loja <span className={styles.req}>*</span>
          </label>
          <input
            ref={inputRef}
            id="project-name"
            name="name"
            className={styles.input}
            placeholder="Ex.: Loja Acme"
            maxLength={120}
            autoComplete="off"
          />

          <ProjectInfoFields
            idPrefix="new-project"
            users={users}
            templateScopes={templateScopes}
          />
          {state.error && <p className={styles.err}>{state.error}</p>}

          <div className={styles.actions}>
            <Button
              type="button"
              variant="ghost"
              onClick={close}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Criando…" : "Criar projeto"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
