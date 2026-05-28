import Anthropic from "@anthropic-ai/sdk";
import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv({ path: path.resolve(__dirname, "..", ".env"), override: true });

export function createClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const keyPreview = apiKey
    ? `${apiKey.slice(0, 18)}...${apiKey.slice(-6)}`
    : "(não definida)";
  console.log(`[env] ANTHROPIC_API_KEY = ${keyPreview}`);
  console.log(`[env] ANTHROPIC_MODEL   = ${process.env.ANTHROPIC_MODEL ?? "(não definida)"}`);
  if (!apiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY não definida. Copie .env.example para .env e preencha a chave."
    );
  }
  return new Anthropic({ apiKey });
}

export function resolveModel(cliModel?: string): string {
  // Padrão = modelo leitor da Blow (extração de tabela).
  return cliModel ?? process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6";
}
