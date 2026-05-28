import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { resolvePythonBin } from "./pythonBin.js";
import type { UnidadeOrbit, StatusUnidade } from "./schemas.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_PATH = path.resolve(__dirname, "..", "tools", "color_analysis.py");

export interface ColorDiagnostico {
  total_quadrados_detectados: number;
  numeros_mapeados: number;
  disponivel: number;
  vendido: number;
  revisar_manualmente: number;
  quadrados_sem_numero: number;
  quadrados_fora_whitelist: number;
}

export interface ColorAnalysisResult {
  mapa: Record<string, StatusUnidade>;
  diagnostico: ColorDiagnostico;
}

export interface OverrideReport {
  sobrescritos: number;
  divergentes: number;
  nao_encontrados: string[];
}

/**
 * Roda o sidecar Python de análise de cor. Lança em caso de falha — o chamador
 * decide se faz fallback (manter status do Claude) ou propaga.
 */
export function runColorAnalysis(
  espelhoPath: string,
  descricoes: string[],
  dpi = 200
): ColorAnalysisResult {
  if (!fs.existsSync(SCRIPT_PATH)) {
    throw new Error(`Sidecar não encontrado: ${SCRIPT_PATH}`);
  }

  // grava a whitelist de descricoes num arquivo temporário
  const tmpFile = path.join(os.tmpdir(), `orbit-descricoes-${Date.now()}.json`);
  fs.writeFileSync(tmpFile, JSON.stringify(descricoes), "utf-8");

  const pythonBin = resolvePythonBin();
  try {
    const proc = spawnSync(
      pythonBin,
      [
        SCRIPT_PATH,
        "--espelho",
        espelhoPath,
        "--dpi",
        String(dpi),
        "--descricoes",
        tmpFile,
      ],
      { encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 }
    );

    if (proc.error) {
      throw new Error(
        `Falha ao executar "${pythonBin}": ${proc.error.message}. ` +
          `Instale Python e as deps (pip install -r tools/requirements.txt) ou defina PYTHON_BIN.`
      );
    }
    // logs do sidecar (stderr) ajudam no diagnóstico
    if (proc.stderr) process.stderr.write(proc.stderr);

    if (proc.status !== 0) {
      throw new Error(`Sidecar retornou código ${proc.status}.`);
    }

    const out = (proc.stdout ?? "").trim();
    if (!out) throw new Error("Sidecar não retornou JSON no stdout.");

    return JSON.parse(out) as ColorAnalysisResult;
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      /* ignora limpeza */
    }
  }
}

/**
 * Sobrescreve APENAS o campo `status` das unidades usando o mapa do opencv.
 * `descricao` e `valor` permanecem intocados.
 */
export function applyColorOverride(
  unidades: UnidadeOrbit[],
  mapa: Record<string, StatusUnidade>
): { unidades: UnidadeOrbit[]; report: OverrideReport } {
  let sobrescritos = 0;
  let divergentes = 0;
  const naoEncontrados: string[] = [];

  const novas = unidades.map((u) => {
    const corStatus = mapa[u.descricao];
    if (corStatus === undefined) {
      naoEncontrados.push(u.descricao);
      return u; // mantém status do Claude
    }
    sobrescritos++;
    if (corStatus !== u.status) divergentes++;
    return { ...u, status: corStatus };
  });

  return {
    unidades: novas,
    report: {
      sobrescritos,
      divergentes,
      nao_encontrados: naoEncontrados,
    },
  };
}

export function printOverrideReport(
  report: OverrideReport,
  diagnostico: ColorDiagnostico
): void {
  console.log("\n--- Análise de cor (opencv + OCR) ---");
  console.log(`  quadrados detectados:   ${diagnostico.total_quadrados_detectados}`);
  console.log(`  números mapeados:       ${diagnostico.numeros_mapeados}`);
  console.log(`  → Disponível:           ${diagnostico.disponivel}`);
  console.log(`  → Vendido:              ${diagnostico.vendido}`);
  console.log(`  → REVISAR_MANUALMENTE:  ${diagnostico.revisar_manualmente}`);
  console.log(`  quadrados sem número:   ${diagnostico.quadrados_sem_numero}`);
  console.log(`  fora da whitelist:      ${diagnostico.quadrados_fora_whitelist}`);
  console.log(`\n  status sobrescritos:    ${report.sobrescritos}`);
  console.log(`  divergiram do Claude:   ${report.divergentes}`);
  console.log(`  não detectados (mantêm Claude): ${report.nao_encontrados.length}`);
  if (report.nao_encontrados.length > 0) {
    const preview = report.nao_encontrados.slice(0, 30).join(", ");
    const extra = report.nao_encontrados.length > 30 ? " ..." : "";
    console.log(`    [${preview}${extra}]`);
  }
}
