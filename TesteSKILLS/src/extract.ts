import type Anthropic from "@anthropic-ai/sdk";
import { ToolInputSchema, type UnidadeBruta } from "./schemas.js";
import { readTextFile } from "./utils.js";
import { buildInputBlocks } from "./inputs.js";
import { resolveServerTools, type ToolContext } from "./serverTools.js";

/**
 * Tool terminal: o modelo SEMPRE termina chamando-a com o resultado final.
 */
const emitTool = {
  name: "emit_unidades",
  description:
    "Retorne o resultado final da extração da tabela de vendas: a lista de unidades imobiliárias. " +
    "Use o status bruto observado: 'Disponível' (livre/à venda/em estoque), 'Reservado' (reserva/proposta), " +
    "ou 'Vendido' para tudo que NÃO está disponível nem reservado (vendido, permuta, indisponível, bloqueado). " +
    "'bloco' é o número do bloco/torre quando existir (ex.: BL01 → 1), senão null. " +
    "'valor' é o valor total da unidade como número.",
  input_schema: {
    type: "object" as const,
    additionalProperties: false,
    properties: {
      unidades: {
        type: "array",
        description: "Lista de unidades extraídas da(s) tabela(s).",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            descricao: { type: "string", description: "Identificador da unidade (ex.: '301', '1702')." },
            bloco: { type: ["number", "null"], description: "Número do bloco/torre, ou null quando não houver." },
            status: { type: "string", enum: ["Disponível", "Reservado", "Vendido"] },
            valor: { type: "number", description: "Valor total da unidade, em número." },
          },
          required: ["descricao", "bloco", "status", "valor"],
        },
      },
      inconsistencias: {
        type: "array",
        items: { type: "string" },
        description: "Opcional: observações sobre dúvidas/ambiguidades na leitura.",
      },
    },
    required: ["unidades"],
  },
} satisfies Anthropic.Tool;

export interface RunParams {
  client: Anthropic;
  model: string;
  skillPath: string;
  /** Arquivo(s) enviados JUNTOS numa única chamada (ex.: tabela + espelho). */
  inputPaths: string[];
  maxTokens: number;
  /** Texto opcional injetado ANTES dos documentos (ex.: nome_empreendimento). */
  userMessageExtra?: string;
  /** Tools server-side (Python) que o modelo pode chamar antes de emitir. */
  serverToolNames?: string[];
}

export interface ExtractResult {
  unidades: UnidadeBruta[];
  inconsistencias: string[];
  usage: { input_tokens: number; output_tokens: number };
}

const MAX_ROUNDS = 6;

export async function runExtraction(params: RunParams): Promise<ExtractResult> {
  const {
    client, model, skillPath, inputPaths, maxTokens, userMessageExtra, serverToolNames,
  } = params;

  const systemPrompt = readTextFile(skillPath);
  const docs = buildInputBlocks(inputPaths);

  const userPrompt = `Você recebeu ${inputPaths.length} arquivo(s) de uma tabela de vendas imobiliária.

Siga estritamente as regras da skill no system prompt. Ao final, chame obrigatoriamente a tool
emit_unidades com o array final em "unidades". Não responda em texto livre.`;

  const content: Anthropic.MessageParam["content"] = [
    ...(userMessageExtra ? [{ type: "text" as const, text: userMessageExtra }] : []),
    ...docs,
    { type: "text", text: userPrompt },
  ];

  const serverTools = resolveServerTools(serverToolNames ?? []);
  const tools: Anthropic.Tool[] = [emitTool, ...serverTools.map((t) => t.def)];
  const ctx: ToolContext = { inputPaths };
  // Sem tools server-side: força emit numa rodada (comportamento padrão).
  // Com tools: tool_choice "any" obriga o modelo a usar tools até emitir.
  const forceEmitOnly = serverTools.length === 0;

  const messages: Anthropic.MessageParam[] = [{ role: "user", content }];
  let inputTokens = 0;
  let outputTokens = 0;

  console.log(
    `\n[extract] Enviando ${inputPaths.length} arquivo(s) (model: ${model}` +
      (serverTools.length ? `, tools: ${serverTools.map((t) => t.def.name).join(", ")}` : "") +
      `)...`
  );

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const resp = await client.messages.create({
      model,
      max_tokens: maxTokens,
      system: systemPrompt,
      tools,
      tool_choice: forceEmitOnly
        ? { type: "tool", name: "emit_unidades" }
        : { type: "any" },
      messages,
    });
    inputTokens += resp.usage.input_tokens;
    outputTokens += resp.usage.output_tokens;

    const toolUses = resp.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
    );

    const emit = toolUses.find((b) => b.name === "emit_unidades");
    if (emit) {
      const toolInput = ToolInputSchema.parse(emit.input);
      return {
        unidades: toolInput.unidades,
        inconsistencias: toolInput.inconsistencias ?? [],
        usage: { input_tokens: inputTokens, output_tokens: outputTokens },
      };
    }

    if (toolUses.length === 0) {
      console.error("[extract] conteúdo retornado:", JSON.stringify(resp.content, null, 2));
      throw new Error("[extract] O modelo não chamou nenhuma tool nem emit_unidades.");
    }

    // Despacha as tools server-side e devolve os tool_result.
    messages.push({ role: "assistant", content: resp.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const tu of toolUses) {
      const tool = serverTools.find((t) => t.def.name === tu.name);
      if (!tool) {
        results.push({
          type: "tool_result",
          tool_use_id: tu.id,
          content: JSON.stringify({ error: `tool desconhecida: ${tu.name}` }),
          is_error: true,
        });
        continue;
      }
      console.log(`[extract] round ${round}: tool_use → ${tu.name}`);
      try {
        const out = tool.run(tu.input as Record<string, unknown>, ctx);
        results.push({ type: "tool_result", tool_use_id: tu.id, content: JSON.stringify(out) });
      } catch (err) {
        results.push({
          type: "tool_result",
          tool_use_id: tu.id,
          content: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
          is_error: true,
        });
      }
    }
    messages.push({ role: "user", content: results });
  }

  throw new Error(`[extract] Máximo de ${MAX_ROUNDS} rounds atingido sem emit_unidades.`);
}

export { emitTool };
