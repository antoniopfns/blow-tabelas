import type { OrbitResult, UnidadeOrbit } from "./schemas.js";

interface ComparisonResult {
  total_no_tools: number;
  total_tools: number;
  descricoes_apenas_no_tools_count: number;
  descricoes_apenas_no_tools: string[];
  descricoes_apenas_tools_count: number;
  descricoes_apenas_tools: string[];
  status_diferentes_count: number;
  valor_diferente_count: number;
}

export function compareResults(
  noTools: OrbitResult,
  tools: OrbitResult
): ComparisonResult {
  const mapNoTools = new Map<string, UnidadeOrbit>(
    noTools.unidades.map((u) => [u.descricao, u])
  );
  const mapTools = new Map<string, UnidadeOrbit>(
    tools.unidades.map((u) => [u.descricao, u])
  );

  const apenasNoTools = [...mapNoTools.keys()].filter(
    (d) => !mapTools.has(d)
  );
  const apenasTools = [...mapTools.keys()].filter(
    (d) => !mapNoTools.has(d)
  );

  const comuns = [...mapNoTools.keys()].filter((d) => mapTools.has(d));

  let statusDiferentes = 0;
  let valorDiferentes = 0;

  for (const desc of comuns) {
    const a = mapNoTools.get(desc)!;
    const b = mapTools.get(desc)!;
    if (a.status !== b.status) statusDiferentes++;
    if (Math.abs(a.valor - b.valor) > 0.01) valorDiferentes++;
  }

  return {
    total_no_tools: noTools.unidades.length,
    total_tools: tools.unidades.length,
    descricoes_apenas_no_tools_count: apenasNoTools.length,
    descricoes_apenas_no_tools: apenasNoTools,
    descricoes_apenas_tools_count: apenasTools.length,
    descricoes_apenas_tools: apenasTools,
    status_diferentes_count: statusDiferentes,
    valor_diferente_count: valorDiferentes,
  };
}

export function printComparison(comparison: ComparisonResult): void {
  console.log("\n==============================");
  console.log("COMPARAÇÃO");
  console.log("==============================");
  console.log(`total_no_tools: ${comparison.total_no_tools}`);
  console.log(`total_tools: ${comparison.total_tools}`);
  console.log(
    `descricoes_apenas_no_tools_count: ${comparison.descricoes_apenas_no_tools_count}`
  );
  if (comparison.descricoes_apenas_no_tools.length > 0) {
    console.log(
      `descricoes_apenas_no_tools: [${comparison.descricoes_apenas_no_tools.join(", ")}]`
    );
  }
  console.log(
    `descricoes_apenas_tools_count: ${comparison.descricoes_apenas_tools_count}`
  );
  if (comparison.descricoes_apenas_tools.length > 0) {
    console.log(
      `descricoes_apenas_tools: [${comparison.descricoes_apenas_tools.join(", ")}]`
    );
  }
  console.log(`status_diferentes_count: ${comparison.status_diferentes_count}`);
  console.log(`valor_diferente_count: ${comparison.valor_diferente_count}`);
}
