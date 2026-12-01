"use client";

import { useRef, useState, type DragEvent, type MouseEvent } from "react";
import { StatusDropdown } from "./StatusDropdown";
import { ImageSlot } from "./ImageSlot";
import { FigmaCheckbox } from "./FigmaCheckbox";
import { CommentCount } from "./CommentCount";
import {
  AssigneeBadge,
  DeviceBadge,
  PriorityBadge,
  ReopenBadge,
} from "./TriageBadges";
import { shouldOpenFromClick } from "./click-target";
import { ACCEPT_ATTR } from "@/lib/image";
import { LinkifiedText } from "@/components/ui/LinkifiedText";
import { POINT_STATUS_META, type PointStatus } from "@/lib/constants";
import { formatDateTime } from "@/lib/format-date";
import { pointAuditLine } from "@/lib/point-audit";
import type { ProjectPointWithActor } from "@/lib/db/queries";
import styles from "./PointCard.module.css";

interface Props {
  point: ProjectPointWithActor;
  number: number;
  pending?: boolean;
  viewerType: "fg" | "external";
  /** true se o visitante pode editar/excluir este ponto (FG, ou dono externo). */
  isOwnPoint: boolean;
  /** Habilita arrastar o card entre colunas (Kanban). */
  canDrag?: boolean;
  /** Card em arraste (feedback visual). */
  dragging?: boolean;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  /** Abre o modal de detalhe (botão do título; clique no corpo é atalho). */
  onOpen?: () => void;
  /** Abre o detalhe já no formulário de edição (página/título/descrição). */
  onEdit?: () => void;
  onStatusChange: (status: PointStatus) => void;
  /** De/para com o Figma — só passado para FG (o externo não vê o checkbox). */
  onInFigmaChange?: (inFigma: boolean) => void;
  onDelete: () => void;
  /** Upload do print em andamento (overlay na miniatura). */
  imageBusy?: boolean;
  /** Anexa/troca o print — só passado se o visitante pode editar o ponto. */
  onImageFile?: (file: File) => void;
  /** Remove a mídia — idem. */
  onImageRemove?: () => void;
}

/** O arraste traz arquivos (do sistema), e não o próprio card? */
function isFileDrag(e: DragEvent<HTMLElement>) {
  return Array.from(e.dataTransfer.types).includes("Files");
}

export function PointCard({
  point,
  number,
  pending,
  viewerType,
  isOwnPoint,
  canDrag = false,
  dragging = false,
  onDragStart,
  onDragEnd,
  onOpen,
  onEdit,
  onStatusChange,
  onInFigmaChange,
  onDelete,
  imageBusy = false,
  onImageFile,
  onImageRemove,
}: Props) {
  const [confirming, setConfirming] = useState(false);
  const [fileOver, setFileOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // O arraste do card só inicia a partir do "corpo": controles interativos
  // (imagem, status, editar, excluir) são marcados com data-no-drag e cancelam o drag.
  function handleDragStart(e: DragEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest("[data-no-drag]")) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = "move";
    onDragStart?.();
  }

  // O controle acessível que abre o detalhe é o botão do título. O clique no
  // corpo do card é só um atalho de mouse — controles internos têm prioridade.
  function handleCardClick(e: MouseEvent<HTMLElement>) {
    if (shouldOpenFromClick(e.target, e.currentTarget)) onOpen?.();
  }

  // Soltar um ARQUIVO em qualquer ponto do card anexa o print. Arrastar o
  // próprio card (mover de coluna) não carrega "Files" e segue para a coluna.
  function handleFileDragOver(e: DragEvent<HTMLElement>) {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
    if (!fileOver) setFileOver(true);
  }
  function handleFileDragLeave(e: DragEvent<HTMLElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setFileOver(false);
  }
  function handleFileDrop(e: DragEvent<HTMLElement>) {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setFileOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onImageFile?.(file);
  }

  // Somente leitura: externo vendo um ponto que NÃO é dele.
  const readOnly = viewerType === "external" && !isOwnPoint;
  // Tag "Qa Cliente": marcador interno da FG — o externo nunca a vê.
  const showQaCliente = viewerType === "fg" && point.createdByIsExternal;
  // "Atualizado por" / "Criado por" (ou nada, no checklist intocado).
  const audit = pointAuditLine(point);
  const statusMeta = POINT_STATUS_META[point.status];

  return (
    <article
      className={[
        styles.card,
        point.isDefault ? styles.checklistCard : "",
        onOpen ? styles.clickable : "",
        canDrag ? styles.draggable : "",
        dragging ? styles.dragging : "",
        fileOver ? styles.fileOver : "",
      ]
        .filter(Boolean)
        .join(" ")}
      draggable={canDrag}
      onDragStart={canDrag ? handleDragStart : undefined}
      onDragEnd={canDrag ? onDragEnd : undefined}
      onClick={onOpen ? handleCardClick : undefined}
      onDragOver={onImageFile ? handleFileDragOver : undefined}
      onDragLeave={onImageFile ? handleFileDragLeave : undefined}
      onDrop={onImageFile ? handleFileDrop : undefined}
    >
      {point.errorImageUrl && (
        <div data-no-drag className={styles.thumb}>
          <ImageSlot
            url={point.errorImageUrl}
            busy={imageBusy}
            onRemove={readOnly ? undefined : onImageRemove}
          />
        </div>
      )}
      {onImageFile && (
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPT_ATTR}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImageFile(file);
            e.target.value = "";
          }}
        />
      )}
      {fileOver && (
        <div className={styles.fileDrop} aria-hidden>
          Solte para anexar o print
        </div>
      )}

      <div className={styles.body}>
        <div className={styles.meta}>
          <span className={styles.num}>{String(number).padStart(2, "0")}</span>
          <PriorityBadge value={point.priority} />
          <DeviceBadge value={point.device} />
          <ReopenBadge count={point.reopenCount} status={point.status} />
          <span className={styles.tag}>{point.category}</span>
          {point.isDefault && (
            <span
              className={styles.checklistTag}
              title="Item do checklist padrão da FG"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M4 12l5 5L20 6"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Checklist
            </span>
          )}
          {showQaCliente && (
            <span className={styles.qaCliente} title="Ponto criado pelo cliente">
              Qa Cliente
            </span>
          )}
          {point.createdViaExtension && (
            <span className={styles.extensao} title="Card criado pela extensão">
              Extensão
            </span>
          )}

          {readOnly ? null : confirming ? (
            <span className={styles.confirm} data-no-drag>
              <span className={styles.confirmLabel}>Excluir este ponto?</span>
              <button
                type="button"
                className={styles.confirmYes}
                onClick={onDelete}
              >
                Excluir
              </button>
              <button
                type="button"
                className={styles.confirmNo}
                onClick={() => setConfirming(false)}
              >
                Cancelar
              </button>
            </span>
          ) : (
            <span className={styles.actions} data-no-drag>
              {onImageFile && !point.errorImageUrl && (
                <button
                  type="button"
                  className={styles.edit}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Anexar print"
                  title="Anexar print (ou arraste a imagem para o card)"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path
                      d="M21 11.5l-8.6 8.6a5 5 0 01-7.1-7.1l8.6-8.6a3.3 3.3 0 014.7 4.7l-8.6 8.6a1.7 1.7 0 01-2.4-2.4l7.9-7.9"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              )}
              {onEdit && (
                <button
                  type="button"
                  className={styles.edit}
                  onClick={onEdit}
                  aria-label="Editar ponto"
                  title="Editar ponto"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path
                      d="M4 20h4L19 9a2.83 2.83 0 00-4-4L4 16v4zM13.5 6.5l4 4"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              )}
              <button
                type="button"
                className={styles.del}
                onClick={() => setConfirming(true)}
                aria-label="Excluir ponto"
                title="Excluir ponto"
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
              </button>
            </span>
          )}
        </div>
        <h3 className={styles.title}>
          {onOpen ? (
            <button
              type="button"
              className={styles.titleBtn}
              onClick={onOpen}
              aria-haspopup="dialog"
            >
              {point.title}
            </button>
          ) : (
            point.title
          )}
        </h3>
        {point.subtitle && (
          <p className={styles.subtitle}>
            <LinkifiedText text={point.subtitle} />
          </p>
        )}
        {point.assigneeName && (
          <div className={styles.assigneeRow}>
            <span className={styles.assigneeLabel}>Correção</span>
            <AssigneeBadge
              name={point.assigneeName}
              avatarUrl={point.assigneeAvatarUrl}
            />
          </div>
        )}
        {(audit || point.commentCount > 0) && (
        <div className={styles.footRow}>
          {audit && (
            <div className={styles.audit} title={`${audit.verb} ${audit.name}`}>
              <span className={styles.auditAvatar} aria-hidden>
                {audit.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={audit.avatarUrl} alt="" />
                ) : (
                  audit.name.trim().charAt(0).toUpperCase()
                )}
              </span>
              <span className={styles.auditText}>
                <span className={styles.auditBy}>
                  {audit.verb} {audit.name}
                </span>
                <span className={styles.auditWhen}>{formatDateTime(audit.at)}</span>
              </span>
            </div>
          )}
          <CommentCount count={point.commentCount} />
        </div>
        )}
      </div>

      <div className={styles.status} data-no-drag>
        {readOnly ? (
          <span className={styles.statusStatic} style={{ color: statusMeta.color }}>
            <span
              className={styles.statusDot}
              style={{ background: statusMeta.color }}
            />
            {statusMeta.label}
          </span>
        ) : (
          <StatusDropdown
            value={point.status}
            isDefault={point.isDefault}
            pending={pending}
            onChange={onStatusChange}
          />
        )}
        {onInFigmaChange && (
          <FigmaCheckbox
            checked={point.inFigma}
            onChange={onInFigmaChange}
            label="Figma"
          />
        )}
      </div>
    </article>
  );
}
