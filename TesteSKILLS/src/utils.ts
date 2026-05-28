import fs from "fs";
import path from "path";

/** Lê qualquer arquivo do disco e retorna como base64 (genérico). */
export function readFileAsBase64(filePath: string): string {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Arquivo não encontrado: ${filePath}`);
  }
  return fs.readFileSync(filePath).toString("base64");
}

export function readTextFile(filePath: string): string {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Arquivo não encontrado: ${filePath}`);
  }
  return fs.readFileSync(filePath, "utf-8");
}

export function saveJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (dir && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

export function printUsage(
  model: string,
  usage: { input_tokens: number; output_tokens: number }
): void {
  const fmt = (n: number) => n.toLocaleString("pt-BR");
  console.log("\n--- Uso da API ---");
  console.log(`  modelo:        ${model}`);
  console.log(`  input tokens:  ${fmt(usage.input_tokens)}`);
  console.log(`  output tokens: ${fmt(usage.output_tokens)}`);
}
