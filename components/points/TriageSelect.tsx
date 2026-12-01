import styles from "./TriageSelect.module.css";

interface Option {
  value: string;
  label: string;
}

type Props = {
  id: string;
  label: string;
  options: readonly Option[];
  /** Texto da opção vazia (valor null). */
  emptyLabel: string;
  disabled?: boolean;
} & (
  | { value: string | null; onChange: (value: string | null) => void; name?: never; defaultValue?: never }
  | { name: string; defaultValue?: string; value?: never; onChange?: never }
);

/**
 * Select rotulado dos campos de triagem (prioridade, dispositivo,
 * responsável). Controlado no detalhe do ponto (salva na hora) ou não
 * controlado no "Novo ponto" (lido pelo `name` no FormData).
 */
export function TriageSelect(props: Props) {
  const { id, label, options, emptyLabel, disabled } = props;
  const controlled = "onChange" in props && props.onChange !== undefined;
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className={styles.select}
        disabled={disabled}
        {...(controlled
          ? {
              value: props.value ?? "",
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                props.onChange!(e.target.value || null),
            }
          : { name: props.name, defaultValue: props.defaultValue ?? "" })}
      >
        <option value="">{emptyLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
