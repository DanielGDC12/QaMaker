"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { deleteProjectAction } from "@/app/projetos/[id]/actions";
import { confirmsProjectName } from "@/lib/project-delete";
import styles from "./ProjectMenu.module.css";

/**
 * Menu "⋯" do projeto: Relatório de QA e a ação destrutiva (excluir). FG-only —
 * a página só renderiza para FG e a action usa `requireFGUser`. A exclusão
 * pede o nome do projeto digitado, conferido também no servidor.
 */
export function ProjectMenu({
  projectId,
  projectName,
}: {
  projectId: string;
  projectName: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLAnchorElement>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const canDelete = confirmsProjectName(typed, projectName);

  // Menu aberto: foca o 1º item; clique fora ou Esc fecham.
  useEffect(() => {
    if (!menuOpen) return;
    firstItemRef.current?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  // Clique no backdrop fecha o diálogo (exceto durante a exclusão).
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const onClick = (e: MouseEvent) => {
      if (e.target === dlg && !pending) dlg.close();
    };
    dlg.addEventListener("click", onClick);
    return () => dlg.removeEventListener("click", onClick);
  }, [pending]);

  function openDeleteDialog() {
    setMenuOpen(false);
    setTyped("");
    setError(null);
    dialogRef.current?.showModal();
  }

  function confirmDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!canDelete || pending) return;
    setError(null);
    startTransition(async () => {
      // Sucesso redireciona para /projetos; só volta aqui com erro.
      const res = await deleteProjectAction(projectId, typed);
      if (res?.error) setError(res.error);
    });
  }

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-label="Mais ações do projeto"
        title="Mais ações"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>

      {menuOpen && (
        <div className={styles.menu} role="menu" aria-label="Ações do projeto">
          <Link
            ref={firstItemRef}
            href={`/projetos/${projectId}/relatorio`}
            role="menuitem"
            className={styles.item}
            onClick={() => setMenuOpen(false)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Relatório de QA
          </Link>
          <button
            type="button"
            role="menuitem"
            className={`${styles.item} ${styles.itemDanger}`}
            onClick={openDeleteDialog}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m2 0v12a1 1 0 01-1 1H8a1 1 0 01-1-1V7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Excluir projeto…
          </button>
        </div>
      )}

      <dialog ref={dialogRef} className={styles.dialog}>
        <form className={styles.body} onSubmit={confirmDelete}>
          <span className={styles.warnIcon} aria-hidden>
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </span>
          <h2 className={styles.title}>Excluir “{projectName}”?</h2>
          <p className={styles.text}>
            Todos os pontos, comentários e imagens deste projeto serão removidos
            permanentemente. Esta ação não pode ser desfeita.
          </p>

          <label className={styles.label} htmlFor="delete-project-name">
            Para confirmar, digite <strong>{projectName}</strong>
          </label>
          <input
            id="delete-project-name"
            className={styles.input}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={projectName}
            autoComplete="off"
            spellCheck={false}
            disabled={pending}
          />
          {error && <p className={styles.err}>{error}</p>}

          <div className={styles.actions}>
            <Button
              variant="ghost"
              onClick={() => dialogRef.current?.close()}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="danger" disabled={!canDelete || pending}>
              {pending ? "Excluindo…" : "Excluir permanentemente"}
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
