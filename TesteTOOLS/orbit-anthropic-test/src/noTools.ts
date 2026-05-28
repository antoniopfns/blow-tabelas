import Anthropic from "@anthropic-ai/sdk";
import { type OrbitResult } from "./schemas.js";
import {
  readPdfAsBase64,
  readTextFile,
  stripMarkdownJson,
  sortUnidades,
  validateUnidades,
  printSummary,
  printUsage,
} from "./utils.js";

interface RunParams {
  client: Anthropic;
  model: string;
  skillPath: string;
  tabelaPath: string;
  espelhoPath: string;
  maxTokens: number;
}

export async function runOrbitNoTools(params: RunParams): Promise<OrbitResult> {
  const { client, model, skillPath, tabelaPath, espelhoPath, maxTokens } = params;

  const systemPrompt = readTextFile(skillPath);
  const tabelaBase64 = readPdfAsBase64(tabelaPath);
  const espelhoBase64 = readPdfAsBase64(espelhoPath);

  const userPrompt = `Você recebeu dois PDFs:
1. Tabela de preços da ORBIT.
2. Espelho visual da ORBIT.

Siga a skill orbit-tabela e extraia TODOS os apartamentos do espelho (exceto Loja 1).

Você pode raciocinar antes se precisar, MAS a sua resposta deve terminar com o array JSON final,
contendo todos os apartamentos, no formato exato abaixo (uma única linha, sem markdown):

[{"descricao":"101","status":"Disponível","valor":334883.82},{"descricao":"102","status":"Vendido","valor":334883.82}]

O array final é obrigatório e deve ser a última coisa na sua resposta. Não escreva nada depois dele.`;

  console.log(`\n[no-tools] Enviando para API (model: ${model})...`);

  const content: Anthropic.MessageParam["content"] = [
    {
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: tabelaBase64 },
    } as Anthropic.ContentBlockParam,
    {
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: espelhoBase64 },
    } as Anthropic.ContentBlockParam,
    { type: "text", text: userPrompt },
  ];

  const stream = client.messages.stream({
    model,
    max_tokens: maxTokens,
    system: systemPrompt,
    messages: [{ role: "user", content }],
  });

  const message = await stream.finalMessage();

  if (message.stop_reason === "max_tokens") {
    console.warn(
      "\n[no-tools] ⚠️  Resposta truncada (max_tokens). Aumente --max-tokens."
    );
  }

  const textBlocks = message.content
    .filter((b) => b.type === "text")
    .map((b) => (b as { type: "text"; text: string }).text)
    .join("\n");

  // O modelo pode raciocinar em texto antes do array. Extraímos o array JSON
  // de dentro da resposta: o trecho [ { ... } ] mais abrangente.
  const match = textBlocks.match(/\[\s*\{[\s\S]*\}\s*\]/);
  const cleaned = match ? match[0] : stripMarkdownJson(textBlocks);

  let unidades;
  try {
    const rawParsed = JSON.parse(cleaned);
    unidades = validateUnidades(rawParsed);
  } catch (err) {
    console.error("\n[no-tools] ERRO ao fazer parse do JSON:");
    console.error(err instanceof Error ? err.message : err);
    console.error("\nTexto cru retornado (últimos 2000 chars):");
    console.error(textBlocks.slice(-2000));
    console.error("\nUsage:", message.usage);
    throw new Error("[no-tools] Falha no parse da resposta");
  }

  const sorted = sortUnidades(unidades);
  printSummary(sorted, "no-tools");
  printUsage(model, message.usage, []);

  return {
    mode: "no-tools",
    unidades: sorted,
    raw: textBlocks,
    usage: message.usage,
  };
}
