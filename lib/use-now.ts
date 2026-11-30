import { useSyncExternalStore } from "react";

/** Granularidade do relógio: o valor só muda a cada 10 s (snapshot estável). */
const TICK_MS = 10_000;

function subscribe(onTick: () => void) {
  const id = setInterval(onTick, TICK_MS);
  return () => clearInterval(id);
}

const getSnapshot = () => Math.floor(Date.now() / TICK_MS) * TICK_MS;
// No servidor (e durante a hidratação) não há "agora": quem usa cai num
// formato absoluto e determinístico, igual nos dois lados.
const getServerSnapshot = () => null;

/**
 * "Agora" (epoch ms) para tempo relativo, seguro para SSR: `null` no servidor
 * e na hidratação, o horário real logo depois — e atualiza sozinho.
 */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
