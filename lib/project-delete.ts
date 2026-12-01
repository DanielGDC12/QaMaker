/**
 * Confirmação de exclusão de projeto: a pessoa precisa digitar o nome do
 * projeto. Compartilhado entre o diálogo (habilita o botão) e a action
 * (revalida no servidor). Ignora só espaços nas pontas; maiúsculas contam.
 */
export function confirmsProjectName(typed: string, projectName: string): boolean {
  const name = projectName.trim();
  return name.length > 0 && typed.trim() === name;
}
