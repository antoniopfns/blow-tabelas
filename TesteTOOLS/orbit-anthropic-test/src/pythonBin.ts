import { spawnSync } from "child_process";

/**
 * Resolve o executável Python que realmente funciona. Permite sobrescrever via
 * PYTHON_BIN no .env. No Windows, o launcher "py" é preferido aos stubs da
 * Microsoft Store ("python"/"python3"), que não executam.
 */
export function resolvePythonBin(): string {
  const candidates = process.env.PYTHON_BIN
    ? [process.env.PYTHON_BIN]
    : process.platform === "win32"
      ? ["py", "python", "python3"]
      : ["python3", "python"];

  for (const bin of candidates) {
    const probe = spawnSync(bin, ["--version"], { encoding: "utf-8" });
    if (!probe.error && probe.status === 0) return bin;
  }
  throw new Error(
    `Nenhum Python executável encontrado (tentei: ${candidates.join(", ")}). ` +
      `Instale Python ou defina PYTHON_BIN no .env.`
  );
}
