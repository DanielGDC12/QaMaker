"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import {
  createReportLinkAction,
  revokeReportLinkAction,
} from "@/app/projetos/[id]/report-actions";
import { formatDate } from "@/lib/format-date";
import { reportOptionsToQuery, type ReportOptions } from "@/lib/report";
import styles from "./ReportToolbar.module.css";

interface LinkRow {
  id: string;
  options: ReportOptions;
  createdAt: Date | string;
  revokedAt: Date | string | null;
}

function optionsLabel(o: ReportOptions): string {
  const parts = [
    o.hideChecklist ? "sem Checklist FG" : "com Checklist FG",
    o.separateOutOfScope ? "fora do escopo separado" : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

/**
 * Barra do relatório (FG-only, some na impressão): opções (na URL),
 * imprimir/salvar PDF e links públicos somente leitura — gerar (com as
 * opções atuais, que ficam fixas no link) e revogar.
 */
export function ReportToolbar({
  projectId,
  options,
  links,
}: {
  projectId: string;
  options: ReportOptions;
  links: LinkRow[];
}) {
  const router = useRouter();
  const [navPending, startNav] = useTransition();
  const [pending, startAction] = useTransition();
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setOption(patch: Partial<ReportOptions>) {
    const next = { ...options, ...patch };
    startNav(() => {
      router.replace(`/projetos/${projectId}/relatorio${reportOptionsToQuery(next)}`, {
        scroll: false,
      });
    });
  }

  function generate() {
    setError(null);
    setCopied(false);
    startAction(async () => {
      const res = await createReportLinkAction(projectId, options);
      if (res.error) setError(res.error);
      else setNewUrl(res.url ?? null);
    });
  }

  function revoke(linkId: string) {
    setError(null);
    startAction(async () => {
      const res = await revokeReportLinkAction(projectId, linkId);
      if (res.error) setError(res.error);
    });
  }

  async function copy() {
    if (!newUrl) return;
    try {
      await navigator.clipboard.writeText(newUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const active = links.filter((l) => !l.revokedAt);

  return (
    <div className={styles.toolbar} data-print-hide data-pending={navPending ? "" : undefined}>
      <div className={styles.row}>
        <Link href={`/projetos/${projectId}`} className={styles.back}>
          ← Voltar ao projeto
        </Link>
        <label className={styles.option}>
          <input
            type="checkbox"
            checked={options.hideChecklist}
            onChange={(e) => setOption({ hideChecklist: e.target.checked })}
          />
          Ocultar itens do Checklist FG
        </label>
        <label className={styles.option}>
          <input
            type="checkbox"
            checked={options.separateOutOfScope}
            onChange={(e) => setOption({ separateOutOfScope: e.target.checked })}
          />
          “Fora do escopo” em seção própria
        </label>
        <Button variant="primary" onClick={() => window.print()}>
          Imprimir / salvar PDF
        </Button>
      </div>

      <details className={styles.links}>
        <summary>
          Link público (somente leitura){active.length > 0 ? ` · ${active.length} ativo(s)` : ""}
        </summary>
        <p className={styles.hint}>
          Quem tiver o link vê só este relatório — sem login, sem acesso ao projeto
          e sem dados internos da FG (responsável pela correção, marcação de Figma
          por ponto, “Qa Cliente”, reaberturas). As opções marcadas acima ficam
          fixas no link.
        </p>
        <Button variant="secondary" size="sm" onClick={generate} disabled={pending}>
          {pending ? "Gerando…" : `Gerar link (${optionsLabel(options)})`}
        </Button>
        {newUrl && (
          <div className={styles.newLink}>
            <code>{newUrl}</code>
            <Button size="sm" variant="primary" onClick={copy}>
              {copied ? "Copiado!" : "Copiar"}
            </Button>
            <span className={styles.once}>Este link não será mostrado de novo.</span>
          </div>
        )}
        {links.length > 0 && (
          <ul className={styles.list}>
            {links.map((l) => (
              <li key={l.id} data-revoked={l.revokedAt ? "" : undefined}>
                <span>
                  Criado em {formatDate(l.createdAt)} · {optionsLabel(l.options)}
                </span>
                {l.revokedAt ? (
                  <span className={styles.revoked}>Revogado</span>
                ) : (
                  <button
                    type="button"
                    className={styles.revoke}
                    onClick={() => revoke(l.id)}
                    disabled={pending}
                  >
                    Revogar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className={styles.err}>{error}</p>}
      </details>
    </div>
  );
}
