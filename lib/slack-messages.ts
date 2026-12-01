import { POINT_STATUS_META, type PointStatus } from "@/lib/constants";
import type { SlackMessage } from "@/lib/slack";

/**
 * Builders das mensagens de notificação (Block Kit) enviadas ao responsável.
 * Puro (sem I/O) — recebe tudo pronto, devolve um SlackMessage. Fácil de testar
 * e mantém `lib/slack.ts` só com o transporte.
 */

/**
 * Resolve o origin do app a partir dos headers da requisição (funciona atrás do
 * proxy da Vercel). Deve ser chamado DENTRO do escopo da request (antes do
 * `after()`), pois `headers()` pode não estar disponível no callback diferido.
 */
export function appOriginFromHeaders(h: Headers): string {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? "https";
  if (host) return `${proto}://${host}`;
  return process.env.AUTH_URL?.replace(/\/$/, "") ?? "";
}

/** Link direto para a página do projeto. */
function projectUrl(origin: string, projectId: string): string {
  return `${origin}/projetos/${projectId}`;
}

/** Bloco de rodapé com o link "Abrir projeto" (ou nada, se não houver origin). */
function linkBlock(origin: string, projectId: string) {
  if (!origin) return [];
  return [
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `<${projectUrl(origin, projectId)}|Abrir projeto →>`,
        },
      ],
    },
  ];
}

function section(text: string) {
  return { type: "section", text: { type: "mrkdwn", text } };
}

interface Base {
  origin: string;
  projectId: string;
  projectName: string;
  actorName: string;
}

/**
 * Ponto reprovado na validação e reaberto (volta para Iniciado). Vai para
 * quem corrige (responsável pela correção, senão o Dev); link direto ao ponto.
 */
export function pointReopenedMessage(
  p: Base & {
    pointId: string;
    pointTitle: string;
    count: number;
    reason: string | null;
  }
): SlackMessage {
  const pointUrl = p.origin
    ? `${projectUrl(p.origin, p.projectId)}?ponto=${encodeURIComponent(p.pointId)}`
    : "";
  const vezes = p.count > 1 ? ` (${p.count}ª vez)` : "";
  return {
    text: `“${p.pointTitle}” foi reaberto${vezes} em ${p.projectName}`,
    blocks: [
      section(
        `*${p.projectName}* — ponto reaberto${vezes}\n` +
          `“${p.pointTitle}” voltou para *Iniciado*\n` +
          (p.reason ? `> ${p.reason.replace(/\n/g, "\n> ")}\n` : "") +
          `_por ${p.actorName}_`
      ),
      ...(pointUrl
        ? [
            {
              type: "context",
              elements: [{ type: "mrkdwn", text: `<${pointUrl}|Abrir ponto →>` }],
            },
          ]
        : []),
    ],
  };
}

/**
 * Você foi definido como responsável pela correção de um ponto. O link abre
 * o projeto já com o modal do ponto (?ponto=<id>).
 */
export function pointAssignedMessage(
  p: Base & { pointId: string; pointTitle: string }
): SlackMessage {
  const pointUrl = p.origin
    ? `${projectUrl(p.origin, p.projectId)}?ponto=${encodeURIComponent(p.pointId)}`
    : "";
  return {
    text: `Você é o responsável pela correção de “${p.pointTitle}” em ${p.projectName}`,
    blocks: [
      section(
        `*${p.projectName}* — novo ponto para você corrigir\n` +
          `“${p.pointTitle}”\n` +
          `_atribuído por ${p.actorName}_`
      ),
      ...(pointUrl
        ? [
            {
              type: "context",
              elements: [{ type: "mrkdwn", text: `<${pointUrl}|Abrir ponto →>` }],
            },
          ]
        : []),
    ],
  };
}

/**
 * Status de um ponto mudou para "aguardando_validacao" (o atendimento precisa
 * validar e mover para Feito) ou para um status de conclusão.
 */
export function pointStatusChangedMessage(
  p: Base & { pointTitle: string; status: PointStatus }
): SlackMessage {
  const statusLabel = POINT_STATUS_META[p.status].label;
  if (p.status === "aguardando_validacao") {
    return {
      text: `“${p.pointTitle}” aguarda validação em ${p.projectName}`,
      blocks: [
        section(
          `*${p.projectName}* — aguardando validação\n` +
            `“${p.pointTitle}” → *${statusLabel}*\n` +
            `_por ${p.actorName}_ · valide e mova para *Feito*`
        ),
        ...linkBlock(p.origin, p.projectId),
      ],
    };
  }
  const text = `“${p.pointTitle}” agora está *${statusLabel}* em ${p.projectName}`;
  return {
    text,
    blocks: [
      section(
        `*${p.projectName}* — status atualizado\n` +
          `“${p.pointTitle}” → *${statusLabel}*\n` +
          `_por ${p.actorName}_`
      ),
      ...linkBlock(p.origin, p.projectId),
    ],
  };
}

/** Um novo ponto foi adicionado ao projeto. */
export function newPointMessage(
  p: Base & { pointTitle: string; viaExtension?: boolean }
): SlackMessage {
  const origem = p.viaExtension ? " _(via extensão)_" : "";
  const text = `Novo ponto em ${p.projectName}: “${p.pointTitle}”`;
  return {
    text,
    blocks: [
      section(
        `*${p.projectName}* — novo ponto${origem}\n` +
          `“${p.pointTitle}”\n` +
          `_por ${p.actorName}_`
      ),
      ...linkBlock(p.origin, p.projectId),
    ],
  };
}

/** O projeto atingiu 100% de pontos auditados. */
export function projectCompletedMessage(p: Base): SlackMessage {
  const text = `🎉 ${p.projectName} foi concluído (100%)`;
  return {
    text,
    blocks: [
      section(
        `🎉 *${p.projectName}* foi *concluído*\n` +
          `Todos os pontos foram auditados.\n` +
          `_último ajuste por ${p.actorName}_`
      ),
      ...linkBlock(p.origin, p.projectId),
    ],
  };
}
