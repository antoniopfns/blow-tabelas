import fs from "fs";
import { UnidadeOrbitSchema, type UnidadeOrbit } from "./schemas.js";
import { z } from "zod";

export function readPdfAsBase64(filePath: string): string {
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

export function stripMarkdownJson(text: string): string {
  return text
    .replace(/^```(?:json)?\s*/m, "")
    .replace(/\s*```\s*$/m, "")
    .trim();
}

export function sortUnidades(unidades: UnidadeOrbit[]): UnidadeOrbit[] {
  return [...unidades].sort((a, b) => {
    const numA = parseInt(a.descricao.replace(/\D/g, ""), 10) || 0;
    const numB = parseInt(b.descricao.replace(/\D/g, ""), 10) || 0;
    return numA - numB;
  });
}

export function validateUnidades(raw: unknown): UnidadeOrbit[] {
  const parsed = z.array(UnidadeOrbitSchema).parse(raw);

  const warnings: string[] = [];

  const hasLoja = parsed.some(
    (u) =>
      u.descricao === "Loja 1" ||
      u.descricao.toLowerCase().includes("loja")
  );
  if (hasLoja) warnings.push("⚠️  Loja 1 presente no resultado — deveria ser ignorada");

  const positiveValues = parsed.map((u) => u.valor).filter((v) => v > 0);
  if (positiveValues.length > 0) {
    const minVal = Math.min(...positiveValues);
    if (minVal <= 100000) {
      warnings.push(
        `⚠️  Menor valor positivo = ${minVal.toFixed(2)} — provavelmente coluna errada (deve ser TOTAL)`
      );
    }
  }

  warnings.forEach((w) => console.warn(w));

  return parsed;
}

export function printSummary(unidades: UnidadeOrbit[], mode: string): void {
  const counts = {
    "Disponível": 0,
    Reservado: 0,
    Vendido: 0,
    REVISAR_MANUALMENTE: 0,
  };
  for (const u of unidades) {
    counts[u.status as keyof typeof counts]++;
  }

  console.log(`\nResumo [${mode}]:`);
  console.log(`  total: ${unidades.length}`);
  console.log(`  Disponível: ${counts["Disponível"]}`);
  console.log(`  Reservado: ${counts.Reservado}`);
  console.log(`  Vendido: ${counts.Vendido}`);
  console.log(`  REVISAR_MANUALMENTE: ${counts.REVISAR_MANUALMENTE}`);
}

const MODEL_PRICING: Record<string, { input: number; output: number }> = {
  "claude-opus-4-7":  { input: 5.00,  output: 25.00 },
  "claude-opus-4-6":  { input: 5.00,  output: 25.00 },
  "claude-sonnet-4-6": { input: 3.00, output: 15.00 },
  "claude-haiku-4-5": { input: 1.00,  output: 5.00  },
};

export interface UsageStats {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

export function printUsage(
  model: string,
  usage: UsageStats,
  toolsUsed: string[]
): void {
  const pricing = MODEL_PRICING[model] ?? { input: 5.00, output: 25.00 };

  const inputTokensBilled =
    usage.input_tokens - (usage.cache_read_input_tokens ?? 0);
  const inputCost  = (inputTokensBilled / 1_000_000) * pricing.input;
  const cacheReadCost = ((usage.cache_read_input_tokens ?? 0) / 1_000_000) * pricing.input * 0.1;
  const outputCost = (usage.output_tokens / 1_000_000) * pricing.output;
  const totalCost  = inputCost + cacheReadCost + outputCost;

  const fmt = (n: number) => n.toLocaleString("pt-BR");

  console.log("\n--- Uso da API ---");
  console.log(`  tools usadas:  ${toolsUsed.length > 0 ? toolsUsed.join(", ") : "nenhuma"}`);
  console.log(`  modelo:        ${model}`);
  console.log(`  input tokens:  ${fmt(usage.input_tokens)}`);
  console.log(`  output tokens: ${fmt(usage.output_tokens)}`);
  if ((usage.cache_creation_input_tokens ?? 0) > 0) {
    console.log(`  cache write:   ${fmt(usage.cache_creation_input_tokens!)} tokens`);
  }
  if ((usage.cache_read_input_tokens ?? 0) > 0) {
    console.log(`  cache read:    ${fmt(usage.cache_read_input_tokens!)} tokens`);
  }
  console.log(`  custo input:   $${inputCost.toFixed(6)}`);
  if ((usage.cache_read_input_tokens ?? 0) > 0) {
    console.log(`  custo cache:   $${cacheReadCost.toFixed(6)}`);
  }
  console.log(`  custo output:  $${outputCost.toFixed(6)}`);
  console.log(`  custo total:   $${totalCost.toFixed(6)}`);
}

export function calcCost(model: string, usage: UsageStats): number {
  const pricing = MODEL_PRICING[model] ?? { input: 5.00, output: 25.00 };
  const inputTokensBilled = usage.input_tokens - (usage.cache_read_input_tokens ?? 0);
  return (
    (inputTokensBilled / 1_000_000) * pricing.input +
    ((usage.cache_read_input_tokens ?? 0) / 1_000_000) * pricing.input * 0.1 +
    (usage.output_tokens / 1_000_000) * pricing.output
  );
}

export function saveJson(filePath: string, data: unknown): void {
  const dir = filePath.substring(0, filePath.lastIndexOf("/")) ||
              filePath.substring(0, filePath.lastIndexOf("\\"));
  if (dir && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}
