"use client";

import { useState } from "react";
import { isVideoUrl } from "@/lib/media";
import { ImageZoomModal } from "./ImageZoomModal";
import styles from "./ImageSlot.module.css";

interface Props {
  /** URL do print/gravação (Blob) ou object URL do preview em envio. */
  url: string;
  /** Upload em andamento (mostra o overlay "Enviando…"). */
  busy?: boolean;
  /** Remove a mídia; ausente = somente leitura (sem botão). */
  onRemove?: () => void;
}

/**
 * Miniatura compacta da mídia do ponto (imagem/GIF ou 1º quadro de vídeo,
 * decidido por `isVideoUrl`). Clique amplia no `ImageZoomModal`. Sem mídia o
 * card não renderiza este componente — anexar fica num botão pequeno e no
 * drop de arquivo do card inteiro (ver PointCard). Estado e upload vivem no
 * board (otimista), para card e modal mostrarem sempre a mesma mídia.
 */
export function ImageSlot({ url, busy = false, onRemove }: Props) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const video = isVideoUrl(url);

  return (
    <div className={styles.slot}>
      <button
        type="button"
        className={styles.previewBtn}
        onClick={() => !busy && setZoomOpen(true)}
        disabled={busy}
        aria-label={video ? "Ampliar gravação do erro" : "Ampliar print do erro"}
      >
        {video ? (
          <video
            src={url}
            muted
            playsInline
            preload="metadata"
            className={styles.preview}
            aria-hidden
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className={styles.preview} />
        )}
        {video && (
          <span className={styles.videoBadge} aria-hidden>
            ▶ Vídeo
          </span>
        )}
      </button>
      {busy && <div className={styles.busy}>Enviando…</div>}
      {onRemove && !busy && (
        <button
          type="button"
          className={styles.remove}
          onClick={onRemove}
          aria-label="Remover mídia"
          title="Remover mídia"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
      <ImageZoomModal
        url={url}
        alt="Print do erro"
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
      />
    </div>
  );
}
