import type { UnidadeBruta, UnidadeCanonica } from "./schemas.js";

const STATUS_CANONICOS = new Set<string>(["Disponível", "Reservado"]);

/** Parte numérica de uma descricao, para ordenação (ex.: "BL01-1702" → 1702). */
function ordinal(descricao: string): number {
  return parseInt(descricao.replace(/\D/g, ""), 10) || 0;
}

/**
 * Projeta para o formato canônico e DESCARTA tudo que não é "Disponível" nem
 * "Reservado" (regra: "Vendido" e indisponíveis não entram na saída).
 * Ordena por (bloco, descricao).
 */
export function toCanonical(unidades: UnidadeBruta[]): UnidadeCanonica[] {
  return unidades
    .filter((u) => STATUS_CANONICOS.has(u.status))
    .map((u) => ({
      descricao: u.descricao,
      bloco: u.bloco,
      status: u.status as UnidadeCanonica["status"],
      valor: u.valor,
    }))
    .sort((a, b) => {
      const blocoA = a.bloco ?? -1;
      const blocoB = b.bloco ?? -1;
      if (blocoA !== blocoB) return blocoA - blocoB;
      return ordinal(a.descricao) - ordinal(b.descricao);
    });
}

export function imprimirResultado(unidades: UnidadeCanonica[]): void {
  console.log(JSON.stringify(unidades, null, 2));
}
