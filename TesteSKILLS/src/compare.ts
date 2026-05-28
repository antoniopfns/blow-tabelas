import type { UnidadeCanonica } from "./schemas.js";

/**
 * Comparação BÁSICA contra um expected.json — diff direto por `descricao`.
 * Espelha o compare.ts do orbit; valor é comparado de forma EXATA (centavo a
 * centavo). Sem score, sem heurística.
 */
export interface ComparacaoResult {
  total_atual: number;
  total_esperado: number;
  apenas_no_atual: string[];
  apenas_no_esperado: string[];
  status_divergente: { descricao: string; atual: string; esperado: string }[];
  valor_divergente: { descricao: string; atual: number; esperado: number }[];
  identico: boolean;
}

/** Chave única por unidade: (bloco, descricao) — evita colisão entre blocos. */
function chave(u: UnidadeCanonica): string {
  return `${u.bloco ?? "null"}::${u.descricao}`;
}

/** Rótulo legível: "BL2-0304" quando há bloco, senão só a descricao. */
function rotulo(u: UnidadeCanonica): string {
  return u.bloco != null ? `BL${u.bloco}-${u.descricao}` : u.descricao;
}

export function compararBasico(
  atual: UnidadeCanonica[],
  esperado: UnidadeCanonica[]
): ComparacaoResult {
  const mapAtual = new Map(atual.map((u) => [chave(u), u]));
  const mapEsperado = new Map(esperado.map((u) => [chave(u), u]));

  const apenas_no_atual = [...mapAtual.values()]
    .filter((u) => !mapEsperado.has(chave(u)))
    .map(rotulo);
  const apenas_no_esperado = [...mapEsperado.values()]
    .filter((u) => !mapAtual.has(chave(u)))
    .map(rotulo);
  const comuns = [...mapAtual.keys()].filter((k) => mapEsperado.has(k));

  const status_divergente: ComparacaoResult["status_divergente"] = [];
  const valor_divergente: ComparacaoResult["valor_divergente"] = [];

  for (const k of comuns) {
    const a = mapAtual.get(k)!;
    const e = mapEsperado.get(k)!;
    if (a.status !== e.status) {
      status_divergente.push({ descricao: rotulo(a), atual: a.status, esperado: e.status });
    }
    if (a.valor !== e.valor) {
      // comparação exata
      valor_divergente.push({ descricao: rotulo(a), atual: a.valor, esperado: e.valor });
    }
  }

  const identico =
    apenas_no_atual.length === 0 &&
    apenas_no_esperado.length === 0 &&
    status_divergente.length === 0 &&
    valor_divergente.length === 0;

  return {
    total_atual: atual.length,
    total_esperado: esperado.length,
    apenas_no_atual,
    apenas_no_esperado,
    status_divergente,
    valor_divergente,
    identico,
  };
}

export function imprimirComparacao(r: ComparacaoResult): void {
  console.log("\n==============================");
  console.log("COMPARAÇÃO (básica, vs expected.json)");
  console.log("==============================");
  console.log(`  total atual:    ${r.total_atual}`);
  console.log(`  total esperado: ${r.total_esperado}`);

  const lista = (arr: string[]) => (arr.length ? `  [${arr.join(", ")}]` : "");
  console.log(`  só no atual:    ${r.apenas_no_atual.length}${lista(r.apenas_no_atual)}`);
  console.log(`  só no esperado: ${r.apenas_no_esperado.length}${lista(r.apenas_no_esperado)}`);

  console.log(`  status difere:  ${r.status_divergente.length}`);
  r.status_divergente.forEach((s) =>
    console.log(`    - ${s.descricao}: atual=${s.atual} esperado=${s.esperado}`)
  );

  console.log(`  valor difere:   ${r.valor_divergente.length}`);
  r.valor_divergente.forEach((v) =>
    console.log(`    - ${v.descricao}: atual=${v.atual} esperado=${v.esperado}`)
  );

  console.log(`\n  => ${r.identico ? "✅ idêntico ao esperado" : "❌ há divergências"}`);
}
