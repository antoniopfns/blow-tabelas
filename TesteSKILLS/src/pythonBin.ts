import { spawnSync } from "node:child_process";

let cached: string | null = null;

/**
 * Resolve o executável Python para os sidecars (tools Python).
 * Ordem: env PYTHON_BIN → "py" (launcher do Windows) → "python3" → "python".
 */
export function resolvePythonBin(): string {
  if (cached) return cached;

  if (process.env.PYTHON_BIN) {
    cached = process.env.PYTHON_BIN;
    return cached;
  }

  const candidates =
    process.platform === "win32"
      ? ["py", "python", "python3"]
      : ["python3", "python"];

  for (const bin of candidates) {
    const res = spawnSync(bin, ["--version"], { encoding: "utf-8" });
    if (res.status === 0) {
      cached = bin;
      return cached;
    }
  }

  throw new Error(
    "Python não encontrado. Instale o Python 3 ou defina a env PYTHON_BIN com o caminho do executável."
  );
}
