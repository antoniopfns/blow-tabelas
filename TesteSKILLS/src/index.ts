import { Command } from "commander";
import path from "path";
import { fileURLToPath } from "url";
import { createClient, resolveModel } from "./anthropicClient.js";
import { runExtraction } from "./extract.js";
import { toCanonical, imprimirResultado } from "./output.js";
import { compararBasico, imprimirComparacao } from "./compare.js";
import { saveJson, printUsage, readTextFile } from "./utils.js";
import { getConstrutora } from "./construtoras.js";
import { ExpectedUnidadesSchema } from "./schemas.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function collect(value: string, prev: string[]): string[] {
  return [...prev, value];
}

const program = new Command();
program
  .name("extract")
  .description("Roda uma skill de extração contra PDF(s) e imprime o JSON canônico")
  .option("--construtora <nome>", "Atalho: usa skill+inputs registrados em src/construtoras.ts")
  .option("--skill <path>", "Caminho do markdown da skill")
  .option("--input <path>", "Arquivo de entrada PDF/XLSX/CSV (repetível: --input a.pdf --input b.pdf)", collect, [])
  .option("--empreendimento <nome>", "Nome do empreendimento (simula nome_empreendimento do banco; usado em XLSX consolidado)")
  .option("--expected <path>", "expected.json de referência (ativa a comparação básica)")
  .option("--model <model>", "Modelo Anthropic (sobrescreve ANTHROPIC_MODEL)")
  .option("--max-tokens <n>", "Máximo de tokens de saída", "16000")
  .option("--out <path>", "Onde salvar o JSON canônico", path.join(ROOT, "outputs", "resultado.json"));

program.parse(process.argv);

const opts = program.opts<{
  construtora?: string;
  skill?: string;
  input: string[];
  empreendimento?: string;
  expected?: string;
  model?: string;
  maxTokens: string;
  out: string;
}>();

async function main() {
  // ── Resolve skill + inputs (via construtora registrada ou flags) ──
  let skillPath: string;
  let inputPaths: string[];
  // --expected explícito tem prioridade; senão usa o expected da construtora.
  let expectedPath: string | undefined = opts.expected;
  // Tools server-side (Python) que a construtora declara usar.
  let serverToolNames: string[] | undefined;

  if (opts.construtora) {
    const c = getConstrutora(opts.construtora);
    skillPath = c.skill;
    // --input (se passado) tem prioridade sobre os inputs do registro
    // (ex.: atalho "hlts" não fixa PDF — o arquivo vem por --input).
    inputPaths =
      opts.input.length > 0 ? opts.input.map((p) => path.resolve(p)) : c.inputs;
    expectedPath = expectedPath ?? c.expected;
    serverToolNames = c.tools;
  } else {
    if (!opts.skill) {
      throw new Error("Informe --skill <path> (ou use --construtora <nome>).");
    }
    skillPath = path.resolve(opts.skill);
    inputPaths = opts.input.map((p) => path.resolve(p));
  }

  if (inputPaths.length === 0) {
    throw new Error(
      "Informe ao menos um --input <arquivo> (ou use uma construtora com inputs registrados)."
    );
  }

  const client = createClient();
  const model = resolveModel(opts.model);
  const maxTokens = parseInt(opts.maxTokens, 10);

  // Simula o `nome_empreendimento` que viria do banco da Blow.
  const userMessageExtra = opts.empreendimento
    ? `nome_empreendimento: "${opts.empreendimento}"`
    : undefined;

  // ── Extração ──
  const { unidades, inconsistencias, usage } = await runExtraction({
    client,
    model,
    skillPath,
    inputPaths,
    maxTokens,
    userMessageExtra,
    serverToolNames,
  });

  // ── Saída canônica ──
  const canonical = toCanonical(unidades);

  console.log("\n==============================");
  console.log("RESULTADO (JSON canônico)");
  console.log("==============================");
  imprimirResultado(canonical);
  saveJson(opts.out, canonical);
  console.log(`\n[saved] ${opts.out}`);

  console.log(
    `\nResumo: ${canonical.length} unidade(s) Disponível/Reservado de ${unidades.length} extraída(s).`
  );
  if (inconsistencias.length > 0) {
    console.log("Inconsistências reportadas pelo modelo:");
    inconsistencias.forEach((i) => console.log(`  - ${i}`));
  }
  printUsage(model, usage);

  // ── Comparação básica (opcional) ──
  if (expectedPath) {
    const expectedRaw = JSON.parse(readTextFile(path.resolve(expectedPath)));
    const esperado = ExpectedUnidadesSchema.parse(expectedRaw);
    const cmp = compararBasico(canonical, esperado);
    imprimirComparacao(cmp);
    saveJson(path.join(ROOT, "outputs", "comparacao.json"), cmp);
  }
}

main().catch((err) => {
  console.error("\nErro fatal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
