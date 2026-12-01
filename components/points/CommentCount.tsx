import styles from "./CommentCount.module.css";

/** Selo "💬 N" de comentários do ponto (card e lista). Nada se N = 0. */
export function CommentCount({ count }: { count: number }) {
  if (count <= 0) return null;
  const label = `${count} ${count === 1 ? "comentário" : "comentários"}`;
  return (
    <span className={styles.badge} title={label} aria-label={label}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M21 12a8 8 0 01-8 8H5l-2 2V6a8 8 0 018-8 8 8 0 018 8z"
          transform="translate(1 2)"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {count}
    </span>
  );
}
