/**
 * Gerador de fixtures de regressão da Riva (dev-only, offline).
 *
 * Parseia o XLSX consolidado e aplica as MESMAS regras determinísticas da skill
 * `riva-tabela` (descartar Vaga/Loja, casar Identificador em ^BL\d+-\d+$,
 * descricao = sufixo, bloco = prefixo int, valor = coluna "VALOR DE ANÚNCIO")
 * para produzir o ground truth por empreendimento (e por torre).
 *
 * NÃO faz parte do runner — é só para gerar `fixtures/riva/*.json`.
 *
 * Uso: npx tsx scripts/gen-riva-fixtures.ts
 */
import * as XLSX from "xlsx";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const XLSX_PATH = path.join(ROOT, "TabelaRIVA", "TABELA RIVA MAIO_2026.xlsx");
const OUT_DIR = path.join(ROOT, "fixtures", "riva");

const DIACRITICOS = /[̀-ͯ]/g;

interface Unidade {
  descricao: string;
  bloco: number | null;
  status: "Disponível";
  valor: number;
}

const norm = (s: unknown): string =>
  String(s ?? "")
    .normalize("NFD")
    .replace(DIACRITICOS, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

const slug = (s: string): string =>
  String(s)
    .normalize("NFD")
    .replace(DIACRITICOS, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

function parseValor(raw: unknown): number {
  if (typeof raw === "number") return Math.round(raw * 100) / 100;
  const s = String(raw ?? "").replace(/[^\d,.-]/g, "");
  // formato BR: . milhar, , decimal
  const normalized = s.replace(/\./g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function colIndex(headers: unknown[], inclui: string): number {
  const alvo = norm(inclui);
  const i = headers.findIndex((h) => norm(h).includes(alvo));
  if (i < 0)
    throw new Error(
      `Coluna não encontrada (contendo "${inclui}"). Headers: ${headers.map(norm).join(" | ")}`
    );
  return i;
}

function ordinal(d: string): number {
  return parseInt(d.replace(/\D/g, ""), 10) || 0;
}

function ordenar(us: Unidade[]): Unidade[] {
  return [...us].sort((a, b) => {
    const ba = a.bloco ?? -1;
    const bb = b.bloco ?? -1;
    if (ba !== bb) return ba - bb;
    return ordinal(a.descricao) - ordinal(b.descricao);
  });
}

function main() {
  const wb = XLSX.read(fs.readFileSync(XLSX_PATH), { type: "buffer" });
  const sheetName = wb.SheetNames[0];
  console.log(`Sheet: "${sheetName}"  | sheets: ${wb.SheetNames.join(", ")}`);
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false });

  const headers = rows[0];
  console.log(`Headers (${headers.length}): ${headers.map((h) => JSON.stringify(h)).join(" | ")}`);

  const cEmp = colIndex(headers, "EMPREENDIMENTO");
  const cId = colIndex(headers, "IDENTIFICADOR");
  const cTipo = colIndex(headers, "TIPO");
  const cValor = colIndex(headers, "ANUNCIO");
  console.log(`Colunas → emp=${cEmp} id=${cId} tipo=${cTipo} valor(anuncio)=${cValor}\n`);

  // empreendimento canônico (como no XLSX) → unidades
  const porEmp = new Map<string, Unidade[]>();
  let totalLinhas = 0;
  let descartes = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;
    const emp = String(row[cEmp] ?? "").trim();
    const id = String(row[cId] ?? "").trim();
    if (!emp && !id) continue;
    totalLinhas++;

    const tipo = String(row[cTipo] ?? "").trim().toLowerCase();
    const ehAptoId = /^BL\d+-\d+$/.test(id);

    if (tipo === "vaga" || tipo === "loja" || !ehAptoId) {
      descartes++;
      continue;
    }

    const descricao = id.split("-").slice(1).join("-");
    const bloco = parseInt(id.match(/^BL(\d+)/)![1], 10);
    const valor = parseValor(row[cValor]);

    if (!porEmp.has(emp)) porEmp.set(emp, []);
    porEmp.get(emp)!.push({ descricao, bloco, status: "Disponível", valor });
  }

  // ── Resumo (validar contra a seção 2B da instrução) ──
  console.log("Empreendimento (XLSX)                     | aptos | blocos");
  console.log("------------------------------------------|-------|-------");
  let totalAptos = 0;
  const ordenados = [...porEmp.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [emp, us] of ordenados) {
    totalAptos += us.length;
    const blocos = [...new Set(us.map((u) => u.bloco))].sort((a, b) => (a ?? 0) - (b ?? 0));
    console.log(`${emp.padEnd(42)}| ${String(us.length).padStart(5)} | ${blocos.join(", ")}`);
  }
  console.log(`\nTotal linhas de dados: ${totalLinhas} | aptos: ${totalAptos} | descartes(vaga/loja): ${descartes}`);
  console.log(`(esperado pela instrução: 219 aptos + 11 descartes = 230)\n`);

  // ── Escrever fixtures ──
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const escrever = (nome: string, us: Unidade[]) => {
    const file = path.join(OUT_DIR, `riva-${nome}.json`);
    fs.writeFileSync(file, JSON.stringify(ordenar(us), null, 2) + "\n", "utf-8");
    console.log(`  ✎ riva-${nome}.json  (${us.length})`);
  };

  // 1 fixture por empreendimento canônico
  for (const [emp, us] of porEmp) escrever(slug(emp), us);
  // empreendimentos que existem só com vaga/loja não aparecem em porEmp → [] explícito
  for (const vazio of ["Be Easy Studios Riva", "Be You Barro Preto", "Go Up Residence"]) {
    if (![...porEmp.keys()].some((e) => norm(e) === norm(vazio))) escrever(slug(vazio), []);
  }

  // variantes por torre (filtro por bloco) para os multi-bloco-por-torre
  for (const emp of ["Reserva dos Buritis", "Neo Pampulha Residence"]) {
    const chave = [...porEmp.keys()].find((e) => norm(e) === norm(emp));
    const us = chave ? porEmp.get(chave)! : [];
    for (let t = 1; t <= 4; t++) {
      escrever(`${slug(emp)}-t${t}`, us.filter((u) => u.bloco === t));
    }
  }

  // caso de erro: nome inexistente → []
  escrever("inexistente", []);

  console.log(`\nFixtures escritos em ${path.relative(ROOT, OUT_DIR)}/`);
}

main();
