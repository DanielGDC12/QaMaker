/**
 * Envia um print para o Blob via `/api/upload` (mesma rota e validação para
 * card, modal de detalhe e "Novo ponto"). Com `pointId`, a rota confere a
 * posse do ponto; sem ele, é o print de um ponto ainda não criado.
 * A validação de tipo/tamanho (`validateImageFile`) roda antes, no cliente,
 * e de novo no servidor.
 */
export async function uploadImageFile(
  projectId: string,
  file: File,
  pointId?: string
): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("projectId", projectId);
  if (pointId) form.append("pointId", pointId);

  const res = await fetch("/api/upload", { method: "POST", body: form });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? "Falha ao enviar a imagem.");
  }
  return (await res.json()).url as string;
}
