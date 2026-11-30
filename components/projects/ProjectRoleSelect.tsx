"use client";

import { useState, useTransition } from "react";
import { Toast } from "@/components/ui/Toast";
import { setProjectRoleAction } from "@/app/projetos/[id]/actions";
import { PROJECT_ROLE_META, type ProjectRole } from "@/lib/project-roles";
import styles from "./ProjectRoleSelect.module.css";

interface Props {
  projectId: string;
  /** Qual responsável este seletor define: Dev ou Atendimento. */
  role: ProjectRole;
  /** E-mail atual nesse papel (null = ninguém). */
  value: string | null;
  /** Usuários FG disponíveis para atribuição. */
  users: { email: string; name: string }[];
}

/**
 * Seletor de um responsável do projeto (Dev ou Atendimento). FG-only — só
 * renderizado para FG. Os dois responsáveis recebem os avisos do Slack.
 * Atualiza otimisticamente e reverte se a action falhar.
 */
export function ProjectRoleSelect({ projectId, role, value, users }: Props) {
  const meta = PROJECT_ROLE_META[role];
  const [current, setCurrent] = useState(value ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onChange(email: string) {
    const previous = current;
    setCurrent(email); // otimista
    startTransition(async () => {
      const res = await setProjectRoleAction(projectId, role, email);
      if (res.error) {
        setCurrent(previous); // reverte
        setError(res.error);
      }
    });
  }

  return (
    <>
      <label className={styles.wrap} data-pending={pending ? "" : undefined}>
        <span className={styles.role}>{meta.label}</span>
        <select
          className={styles.select}
          value={current}
          disabled={pending}
          aria-label={`${meta.label} do projeto`}
          data-empty={current ? undefined : ""}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{meta.empty}</option>
          {users.map((u) => (
            <option key={u.email} value={u.email}>
              {u.name}
            </option>
          ))}
        </select>
        <svg
          className={styles.caret}
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden
        >
          <path
            d="M6 9l6 6 6-6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </label>
      {error && (
        <Toast message={error} variant="error" onDismiss={() => setError(null)} />
      )}
    </>
  );
}
