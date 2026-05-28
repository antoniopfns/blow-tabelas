/**
 * Gerador do fixture de regressão da RFREITAS (dev-only, offline).
 *
 * Reusa a MESMA tool determinística do runner (extract_pdf_table_with_colors via
 * serverTools) e aplica o mapeamento da skill `rfreitas-tabela`:
 *   - APTO não-numérico → descarta (vaga avulsa)
 *   - anchor_color preto [0,0,0] → Disponível ; vermelho [1,0,0] → Vendido
 *   - valor = parse BR da coluna PREÇO
 * Escreve só as DISPONÍVEIS (formato canônico) em fixtures/rfreitas/rfreitas-soho.json
 * e cruza com os totais publicados (38 unidades / R$ 52.718.200,00).
 *
 * Uso: npx tsx scripts/gen-rfreitas-fixture.ts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SERVER_TOOLS } from "../src/serverTools.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PDF = path.join(ROOT, "TabelaRFREITAS", "3b77aba8-722a-40f1-ac6a-3f851036bcef.pdf");
const OUT = path.join(ROOT, "fixtures", "rfreitas", "rfreitas-soho.json");

interface Row { cells: string[]; anchor_color: number[] | null }
interface Table { header: string[]; rows: Row[] }

function parseValor(raw: string): number {
  const s = String(raw ?? "").replace(/[^\d,.-]/g, "");
  const normalized = s.replace(/\./g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function colIdx(header: string[], inclui: string): number {
  return header.findIndex((h) => h.toUpperCase().includes(inclui.toUpperCase()));
}

function sameColor(c: number[] | null, target: [number, number, number]): boolean {
  return !!c && c.length >= 3 && c[0] === target[0] && c[1] === target[1] && c[2] === target[2];
}

function main() {
  const out = SERVER_TOOLS.extract_pdf_table_with_colors.run(
    { color_anchor_column_keyword: "APTO" },
    { inputPaths: [PDF] }
  ) as { tables: Table[] };

  let disponivel = 0;
  let vendido = 0;
  let descartados = 0;
  let semCor = 0;
  const canonicas: { descricao: string; bloco: null; status: "Disponível"; valor: number }[] = [];

  for (const t of out.tables) {
    const iApto = colIdx(t.header, "APTO");
    const iPreco = colIdx(t.header, "PREÇO") >= 0 ? colIdx(t.header, "PREÇO") : colIdx(t.header, "PRE");
    for (const row of t.rows) {
      const apto = (row.cells[iApto] ?? "").trim();
      if (!/^\d+$/.test(apto)) { descartados++; continue; }
      if (row.anchor_color === null) { semCor++; continue; }
      const valor = parseValor(row.cells[iPreco] ?? "");
      if (sameColor(row.anchor_color, [0, 0, 0])) {
        disponivel++;
        canonicas.push({ descricao: apto, bloco: null, status: "Disponível", valor });
      } else if (sameColor(row.anchor_color, [1, 0, 0])) {
        vendido++;
      } else {
        descartados++;
      }
    }
  }

  canonicas.sort((a, b) => (parseInt(a.descricao, 10) || 0) - (parseInt(b.descricao, 10) || 0));

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(canonicas, null, 2) + "\n", "utf-8");

  const soma = canonicas.reduce((s, u) => s + u.valor, 0);
  const fmtBR = soma.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  console.log(`tabelas: ${out.tables.length}`);
  console.log(`Disponível: ${disponivel} | Vendido: ${vendido} | descartados(apto não-num): ${descartados} | sem cor: ${semCor}`);
  console.log(`soma Disponível: R$ ${fmtBR}`);
  console.log(`\nesperado (instrução): 38 Disponível / R$ 52.718.200,00`);
  console.log(disponivel === 38 && Math.round(soma * 100) === 5271820000 ? "✅ BATE" : "❌ DIVERGE");
  console.log(`\nfixture: ${path.relative(ROOT, OUT)}`);
}

main();
