import { PLATFORMS } from "@/lib/project-fields";
import { PROJECT_URL_MAX } from "@/lib/project-links";
import { PROJECT_ROLE_META } from "@/lib/project-roles";
import styles from "./ProjectInfoFields.module.css";

interface Defaults {
  platform?: string | null;
  storeUrl?: string | null;
  runrunUrl?: string | null;
  figmaUrl?: string | null;
  adminUrl?: string | null;
}

const URL_FIELDS = [
  { name: "storeUrl", label: "URL da loja / homologação", placeholder: "https://loja.com.br" },
  { name: "runrunUrl", label: "Task no Runrun", placeholder: "https://runrun.it/…" },
  { name: "figmaUrl", label: "Figma", placeholder: "https://www.figma.com/design/…" },
  { name: "adminUrl", label: "Admin", placeholder: "https://loja.com.br/admin" },
] as const;

/**
 * Campos de dados do projeto (plataforma + links), compartilhados entre o
 * modal "Novo projeto" e "Editar dados do projeto". Com `users`, mostra
 * também Dev e Atendimento (só na criação — depois eles são trocados pelos
 * seletores do cabeçalho). Inputs não controlados: o form lê pelo `name`.
 */
export function ProjectInfoFields({
  idPrefix,
  defaults = {},
  users,
}: {
  idPrefix: string;
  defaults?: Defaults;
  users?: { email: string; name: string }[];
}) {
  return (
    <div className={styles.grid}>
      <div className={styles.field}>
        <label className={styles.label} htmlFor={`${idPrefix}-platform`}>
          Plataforma
        </label>
        <select
          id={`${idPrefix}-platform`}
          name="platform"
          className={styles.input}
          defaultValue={defaults.platform ?? ""}
        >
          <option value="">Não informada</option>
          {PLATFORMS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {URL_FIELDS.map((f) => (
        <div key={f.name} className={styles.field}>
          <label className={styles.label} htmlFor={`${idPrefix}-${f.name}`}>
            {f.label} <span className={styles.optional}>(opcional)</span>
          </label>
          <input
            id={`${idPrefix}-${f.name}`}
            name={f.name}
            className={styles.input}
            defaultValue={defaults[f.name] ?? ""}
            placeholder={f.placeholder}
            maxLength={PROJECT_URL_MAX}
            autoComplete="off"
          />
        </div>
      ))}

      {users &&
        (["dev", "atendimento"] as const).map((role) => (
          <div key={role} className={styles.field}>
            <label className={styles.label} htmlFor={`${idPrefix}-${role}`}>
              {PROJECT_ROLE_META[role].label}
            </label>
            <select
              id={`${idPrefix}-${role}`}
              name={role === "dev" ? "devEmail" : "atendimentoEmail"}
              className={styles.input}
              defaultValue=""
            >
              <option value="">{PROJECT_ROLE_META[role].empty}</option>
              {users.map((u) => (
                <option key={u.email} value={u.email}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        ))}

      <p className={styles.hint}>
        Visível só para a FG. No Admin, guarde só o link — nunca usuário e senha.
      </p>
    </div>
  );
}
