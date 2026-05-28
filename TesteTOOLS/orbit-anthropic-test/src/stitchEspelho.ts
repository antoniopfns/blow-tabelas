import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { resolvePythonBin } from "./pythonBin.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_PATH = path.resolve(__dirname, "..", "tools", "stitch_espelho.py");
const STITCHED_OUT = path.resolve("outputs", "espelho-stitched.pdf");

/**
 * Garante que existe uma versão stitched do espelho (sem quebras de página)
 * e retorna o caminho. Usa cache: só regenera se o source for mais novo que
 * o stitched (ou se o stitched não existir).
 *
 * O PDF stitched é usado tanto pela request ao Claude quanto pelo
 * color_analysis.py — assim quadrados na fronteira da quebra ficam inteiros
 * em ambos os caminhos.
 */
export function prepareEspelho(espelhoPath: string, dpi = 200): string {
  if (!fs.existsSync(espelhoPath)) {
    throw new Error(`Espelho não encontrado: ${espelhoPath}`);
  }
  if (!fs.existsSync(SCRIPT_PATH)) {
    throw new Error(`Sidecar não encontrado: ${SCRIPT_PATH}`);
  }

  // Cache: pula stitching se o output já existir e for mais novo que o input
  if (fs.existsSync(STITCHED_OUT)) {
    const srcM = fs.statSync(espelhoPath).mtimeMs;
    const outM = fs.statSync(STITCHED_OUT).mtimeMs;
    if (outM >= srcM) {
      console.log(`[espelho] cache HIT: ${STITCHED_OUT}`);
      return STITCHED_OUT;
    }
    console.log("[espelho] cache MISS (source mais novo) — regenerando");
  }

  fs.mkdirSync(path.dirname(STITCHED_OUT), { recursive: true });

  const pythonBin = resolvePythonBin();
  const proc = spawnSync(
    pythonBin,
    [SCRIPT_PATH, "--input", espelhoPath, "--output", STITCHED_OUT, "--dpi", String(dpi)],
    { encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 }
  );

  if (proc.error) {
    throw new Error(
      `Falha ao executar "${pythonBin}": ${proc.error.message}. ` +
        `Instale Python e as deps (pip install -r tools/requirements.txt) ou defina PYTHON_BIN.`
    );
  }
  if (proc.stderr) process.stderr.write(proc.stderr);
  if (proc.status !== 0) {
    throw new Error(`Sidecar retornou código ${proc.status}.`);
  }
  if (!fs.existsSync(STITCHED_OUT)) {
    throw new Error(`Sidecar não produziu o arquivo esperado: ${STITCHED_OUT}`);
  }
  return STITCHED_OUT;
}
