"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PLATFORMS } from "@/lib/project-fields";
import {
  NO_PLATFORM,
  NO_RESPONSIBLE,
  projectListHref,
  type ProjectFilters as Filters,
} from "@/lib/project-filters";
import styles from "./ProjectFilters.module.css";

interface Props {
  filters: Filters;
  status: string | null;
  users: { email: string; name: string }[];
}

/**
 * Busca por nome + filtros de pessoa (Dev ou Atendimento) e plataforma da
 * lista /projetos. Tudo vai para a URL (`router.replace`) e o servidor
 * filtra — combinável com as abas de status, que preservam estes filtros.
 */
export function ProjectFilters({ filters, status, users }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);

  function go(patch: Parameters<typeof projectListHref>[1]) {
    startTransition(() => {
      router.replace(projectListHref({ ...filters, status }, patch), {
        scroll: false,
      });
    });
  }

  // Busca com debounce: só navega quando a pessoa para de digitar.
  useEffect(() => {
    const next = q.trim();
    if (next === filters.q) return;
    const t = setTimeout(() => {
      startTransition(() => {
        router.replace(projectListHref({ ...filters, status }, { q: next }), {
          scroll: false,
        });
      });
    }, 300);
    return () => clearTimeout(t);
  }, [q, filters, status, router]);

  const active = Boolean(filters.q || filters.pessoa || filters.plataforma);

  return (
    <div className={styles.bar} data-pending={pending ? "" : undefined}>
      <div className={styles.search}>
        <svg className={styles.searchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
          <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
          <path d="M21 21l-4.35-4.35" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          className={styles.searchInput}
          placeholder="Buscar projeto pelo nome…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar projeto pelo nome"
        />
      </div>

      <select
        className={styles.select}
        value={filters.pessoa ?? ""}
        onChange={(e) => go({ pessoa: e.target.value || null })}
        aria-label="Filtrar por pessoa (Dev ou Atendimento)"
      >
        <option value="">Todas as pessoas</option>
        <option value={NO_RESPONSIBLE}>Sem Dev ou Atendimento</option>
        {users.map((u) => (
          <option key={u.email} value={u.email}>
            {u.name}
          </option>
        ))}
      </select>

      <select
        className={styles.select}
        value={filters.plataforma ?? ""}
        onChange={(e) => go({ plataforma: e.target.value || null })}
        aria-label="Filtrar por plataforma"
      >
        <option value="">Todas as plataformas</option>
        <option value={NO_PLATFORM}>Sem plataforma</option>
        {PLATFORMS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>

      {active && (
        <button
          type="button"
          className={styles.clear}
          onClick={() => {
            setQ("");
            go({ q: null, pessoa: null, plataforma: null });
          }}
        >
          Limpar filtros
        </button>
      )}
    </div>
  );
}
