import { describe, it, expect } from "vitest";
import {
  POINT_STATUSES,
  canSetStatus,
  calcProgress,
  deriveProjectStatus,
} from "@/lib/constants";
import {
  isProjectRole,
  notificationRecipients,
  PROJECT_ROLE_META,
} from "@/lib/project-roles";
import { pointStatusChangedMessage } from "@/lib/slack-messages";

const avulso = (status: (typeof POINT_STATUSES)[number]) => ({ status, isDefault: false });
const checklist = (status: (typeof POINT_STATUSES)[number]) => ({ status, isDefault: true });

describe("canSetStatus (fluxo obrigatório)", () => {
  it("ponto avulso: Feito só a partir de Aguardando validação", () => {
    for (const from of POINT_STATUSES) {
      expect(canSetStatus(avulso(from), "feito")).toBe(
        from === "aguardando_validacao" || from === "feito"
      );
    }
  });

  it("item do Checklist FG: vai direto para Feito de qualquer status", () => {
    for (const from of POINT_STATUSES) {
      expect(canSetStatus(checklist(from), "feito")).toBe(true);
    }
  });

  it("as demais transições são livres (inclusive voltar e Não possível)", () => {
    for (const from of POINT_STATUSES) {
      for (const to of POINT_STATUSES) {
        if (to === "feito") continue;
        expect(canSetStatus(avulso(from), to)).toBe(true);
        expect(canSetStatus(checklist(from), to)).toBe(true);
      }
    }
  });
});

describe("Aguardando validação não conta como auditado", () => {
  it("fica fora do progresso e do 'Concluído'", () => {
    const p = calcProgress([
      { status: "feito" },
      { status: "aguardando_validacao" },
    ]);
    expect(p).toEqual({ total: 2, done: 1, pct: 50, excluded: 0 });
    expect(deriveProjectStatus(calcProgress([{ status: "aguardando_validacao" }]).pct)).toBe(
      "a_iniciar"
    );
  });
});

describe("notificationRecipients (Dev + Atendimento)", () => {
  const dev = "dev@agenciafg.com.br";
  const atd = "atendimento@agenciafg.com.br";

  it("avisa os dois", () => {
    expect(notificationRecipients({ devEmail: dev, atendimentoEmail: atd })).toEqual([dev, atd]);
  });

  it("não avisa quem fez a ação", () => {
    expect(notificationRecipients({ devEmail: dev, atendimentoEmail: atd }, dev)).toEqual([atd]);
  });

  it("mesma pessoa nos dois papéis recebe uma DM só", () => {
    expect(notificationRecipients({ devEmail: dev, atendimentoEmail: dev })).toEqual([dev]);
  });

  it("papel vazio é ignorado; sem ninguém, lista vazia", () => {
    expect(notificationRecipients({ devEmail: null, atendimentoEmail: atd })).toEqual([atd]);
    expect(notificationRecipients({ devEmail: null, atendimentoEmail: null })).toEqual([]);
  });
});

describe("papéis do projeto", () => {
  it("só Dev e Atendimento são válidos", () => {
    expect(isProjectRole("dev")).toBe(true);
    expect(isProjectRole("atendimento")).toBe(true);
    expect(isProjectRole("responsavel")).toBe(false);
    expect(PROJECT_ROLE_META.dev.label).toBe("Dev");
  });
});

describe("mensagem do Slack para Aguardando validação", () => {
  it("pede a validação e leva ao projeto", () => {
    const msg = pointStatusChangedMessage({
      origin: "https://qa.exemplo.com",
      projectId: "p1",
      projectName: "Guess",
      actorName: "Ana",
      pointTitle: "Banner",
      status: "aguardando_validacao",
    });
    expect(msg.text).toBe("“Banner” aguarda validação em Guess");
    expect(JSON.stringify(msg.blocks)).toContain("valide e mova para *Feito*");
  });
});
