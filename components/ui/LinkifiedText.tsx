import { Fragment } from "react";
import { splitLinks } from "@/lib/linkify";
import styles from "./LinkifiedText.module.css";

/**
 * Texto livre com URLs http(s) clicáveis (abrem em nova aba). Renderiza só
 * elementos React — nada de HTML cru. As quebras de linha seguem no texto;
 * quem exibe decide com `white-space` (pre-wrap/pre-line).
 */
export function LinkifiedText({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((seg, i) =>
        seg.type === "link" ? (
          <a
            key={i}
            href={seg.href}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
            // Não inicia arraste do card do Kanban a partir do link.
            data-no-drag
          >
            {seg.value}
          </a>
        ) : (
          <Fragment key={i}>{seg.value}</Fragment>
        )
      )}
    </>
  );
}
