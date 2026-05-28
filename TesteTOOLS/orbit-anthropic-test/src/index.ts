import { Command } from "commander";
import path from "path";
import { createClient, resolveModel } from "./anthropicClient.js";
import { runOrbitNoTools } from "./noTools.js";
import { runOrbitWithTools } from "./withTools.js";
import { compareResults, printComparison } from "./compare.js";
import { saveJson, calcCost, type UsageStats } from "./utils.js";
import {
  runColorAnalysis,
  applyColorOverride,
  printOverrideReport,
  type ColorAnalysisResult,
} from "./colorOverride.js";
import { prepareEspelho } from "./stitchEspelho.js";
import type { OrbitResult } from "./schemas.js";

const program = new Command();

program
  .name("orbit")
  .description("Testa extração da tabela ORBIT via Anthropic API")
  .requiredOption("--mode <mode>", "Modo: no-tools | tools | both")
  .requiredOption("--skill <path>", "Caminho do markdown da skill ORBIT")
  .requiredOption("--tabela <path>", "Caminho do PDF da tabela de preços")
  .requiredOption("--espelho <path>", "Caminho do PDF do espelho visual")
  .option("--model <model>", "Modelo Anthropic (sobrescreve ANTHROPIC_MODEL)")
  .option("--max-tokens <n>", "Máximo de tokens de saída", "50000")
  .option("--no-analise-cor", "Desliga a análise de cor (opencv) — mantém o status do Claude")
  .option("--no-stitch-espelho", "Desliga o pré-processamento do espelho (quebras de página)");

program.parse(process.argv);

const opts = program.opts<{
  mode: string;
  skill: string;
  tabela: string;
  espelho: string;
  model?: string;
  maxTokens: string;
  analiseCor: boolean;
  stitchEspelho: boolean;
}>();

const validModes = ["no-tools", "tools", "both"];
if (!validModes.includes(opts.mode)) {
  console.error(`Modo inválido: "${opts.mode}". Use: no-tools | tools | both`);
  process.exit(1);
}

const client = createClient();
const model = resolveModel(opts.model);
const maxTokens = parseInt(opts.maxTokens, 10);

// Pré-processamento do espelho (stitching) — remove quebras de página antes
// de enviar ao Claude e ao opencv. Falha silenciosa: usa o original.
let espelhoPath = path.resolve(opts.espelho);
if (opts.stitchEspelho) {
  try {
    const stitched = prepareEspelho(espelhoPath);
    espelhoPath = stitched;
    console.log(`[espelho] usando versão stitched: ${stitched}`);
  } catch (err) {
    console.warn(
      "\n⚠️  Pré-processamento do espelho (stitch) falhou — usando PDF original."
    );
    console.warn("   " + (err instanceof Error ? err.message : String(err)));
  }
}

const runParams = {
  client,
  model,
  skillPath: path.resolve(opts.skill),
  tabelaPath: path.resolve(opts.tabela),
  espelhoPath,
  maxTokens,
};

// ── Análise de cor (opencv): roda uma vez, reusa o mapa nos dois modos ──
let colorCache: ColorAnalysisResult | null = null;
let colorFailed = false;

function getColorMap(descricoes: string[]): ColorAnalysisResult | null {
  if (colorFailed || colorCache) return colorCache;
  try {
    colorCache = runColorAnalysis(runParams.espelhoPath, descricoes);
    saveJson("./outputs/cor-mapa.json", colorCache);
    return colorCache;
  } catch (err) {
    colorFailed = true;
    console.warn("\n⚠️  Análise de cor (opencv) falhou — mantendo o status do Claude.");
    console.warn("   " + (err instanceof Error ? err.message : String(err)));
    return null;
  }
}

/** Sobrescreve o status pelo opencv, sem tocar em descricao/valor. */
function maybeOverride(result: OrbitResult): void {
  if (!opts.analiseCor) return;
  const color = getColorMap(result.unidades.map((u) => u.descricao));
  if (!color) return;
  const { unidades, report } = applyColorOverride(result.unidades, color.mapa);
  result.unidades = unidades;
  printOverrideReport(report, color.diagnostico);
}

async function main() {
  let noToolsResult: OrbitResult | undefined;
  let toolsResult: OrbitResult | undefined;

  if (opts.mode === "no-tools" || opts.mode === "both") {
    console.log("\n==============================");
    console.log("RESULTADO SEM TOOLS");
    console.log("==============================");
    noToolsResult = await runOrbitNoTools(runParams);
    maybeOverride(noToolsResult);
    console.log("\n" + JSON.stringify(noToolsResult.unidades, null, 2));
    saveJson("./outputs/no-tools.json", noToolsResult.unidades);
  }

  if (opts.mode === "tools" || opts.mode === "both") {
    console.log("\n==============================");
    console.log("RESULTADO COM TOOLS");
    console.log("==============================");
    toolsResult = await runOrbitWithTools(runParams);
    maybeOverride(toolsResult);
    console.log("\n" + JSON.stringify(toolsResult.unidades, null, 2));
    saveJson("./outputs/tools.json", toolsResult.unidades);
  }

  if (opts.mode === "both" && noToolsResult && toolsResult) {
    const comparison = compareResults(noToolsResult, toolsResult);
    printComparison(comparison);
    saveJson("./outputs/comparison.json", comparison);

    const costNoTools = calcCost(model, noToolsResult.usage as UsageStats);
    const costTools   = calcCost(model, toolsResult.usage as UsageStats);
    console.log("\n--- Custo total da sessão ---");
    console.log(`  sem tools:  $${costNoTools.toFixed(6)}`);
    console.log(`  com tools:  $${costTools.toFixed(6)}`);
    console.log(`  TOTAL:      $${(costNoTools + costTools).toFixed(6)}`);
  }
}

main().catch((err) => {
  console.error("\nErro fatal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
