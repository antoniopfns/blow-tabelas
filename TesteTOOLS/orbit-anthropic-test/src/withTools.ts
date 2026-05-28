import type Anthropic from "@anthropic-ai/sdk";
import { type OrbitResult, ToolInputSchema } from "./schemas.js";
import {
  readPdfAsBase64,
  readTextFile,
  sortUnidades,
  validateUnidades,
  printSummary,
  printUsage,
} from "./utils.js";

const orbitTool = {
  name: "emit_orbit_unidades",
  description:
    "Use esta tool para retornar o resultado final da extração da tabela ORBIT. A lista de unidades deve vir do espelho visual; o valor deve vir da coluna TOTAL da tabela pelo par (PAV, m²); Loja 1 deve ser excluída; status deve vir exclusivamente da cor do quadrado.",
  input_schema: {
    type: "object" as const,
    additionalProperties: false,
    properties: {
      unidades: {
        type: "array",
        description:
          "Array final de unidades ORBIT, ordenado numericamente por descricao.",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            descricao: {
              type: "string",
              description:
                "Número do apartamento como aparece no espelho, sem incluir Loja 1.",
            },
            status: {
              type: "string",
              enum: [
                "Disponível",
                "Reservado",
                "Vendido",
                "REVISAR_MANUALMENTE",
              ],
              description:
                "Status padronizado vindo exclusivamente da cor do quadrado no espelho.",
            },
            valor: {
              type: "number",
              description: "Valor da coluna TOTAL, em número float.",
            },
          },
          required: ["descricao", "status", "valor"],
        },
      },
      log: {
        type: "object",
        additionalProperties: false,
        properties: {
          total_unidades: { type: "number" },
          disponivel: { type: "number" },
          reservado: { type: "number" },
          vendido: { type: "number" },
          revisar_manualmente: { type: "number" },
          inconsistencias: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: [
          "total_unidades",
          "disponivel",
          "reservado",
          "vendido",
          "revisar_manualmente",
          "inconsistencias",
        ],
      },
    },
    required: ["unidades", "log"],
  },
} satisfies Anthropic.Tool;

interface RunParams {
  client: Anthropic;
  model: string;
  skillPath: string;
  tabelaPath: string;
  espelhoPath: string;
  maxTokens: number;
}

export async function runOrbitWithTools(
  params: RunParams
): Promise<OrbitResult> {
  const { client, model, skillPath, tabelaPath, espelhoPath, maxTokens } =
    params;

  const systemPrompt = readTextFile(skillPath);
  const tabelaBase64 = readPdfAsBase64(tabelaPath);
  const espelhoBase64 = readPdfAsBase64(espelhoPath);

  const userPrompt = `Você recebeu dois PDFs:
1. Tabela de preços da ORBIT.
2. Espelho visual da ORBIT.

Siga estritamente a skill orbit-tabela.

Não responda em texto livre.
Chame obrigatoriamente a tool emit_orbit_unidades com o array final em unidades.`;

  console.log(`\n[with-tools] Enviando para API (model: ${model})...`);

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
    tools: [orbitTool],
    tool_choice: { type: "tool", name: "emit_orbit_unidades" },
    messages: [{ role: "user", content }],
  });

  const message = await stream.finalMessage();

  const toolUseBlock = message.content.find(
    (b) => b.type === "tool_use" && b.name === "emit_orbit_unidades"
  ) as (Anthropic.ToolUseBlock & { name: "emit_orbit_unidades" }) | undefined;

  if (!toolUseBlock) {
    console.error("\n[with-tools] ERRO: tool emit_orbit_unidades não foi chamada");
    console.error("Conteúdo retornado:", JSON.stringify(message.content, null, 2));
    throw new Error("[with-tools] A tool emit_orbit_unidades não foi invocada");
  }

  const toolInput = ToolInputSchema.parse(toolUseBlock.input);

  let unidades;
  try {
    unidades = validateUnidades(toolInput.unidades);
  } catch (err) {
    console.error("\n[with-tools] ERRO ao validar unidades da tool:");
    console.error(err instanceof Error ? err.message : err);
    throw err;
  }

  const sorted = sortUnidades(unidades);
  printSummary(sorted, "with-tools");

  const toolsUsed = message.content
    .filter((b) => b.type === "tool_use")
    .map((b) => (b as Anthropic.ToolUseBlock).name);
  printUsage(model, message.usage, toolsUsed);

  if (toolInput.log.inconsistencias.length > 0) {
    console.log("\n[with-tools] Inconsistências reportadas pelo modelo:");
    toolInput.log.inconsistencias.forEach((inc) => console.log(`  - ${inc}`));
  }

  return {
    mode: "tools",
    unidades: sorted,
    raw: toolInput.log,
    usage: message.usage,
  };
}
