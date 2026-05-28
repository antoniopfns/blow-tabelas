import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type Anthropic from "@anthropic-ai/sdk";
import { resolvePythonBin } from "./pythonBin.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOOLS_DIR = path.resolve(__dirname, "..", "tools");

/** Contexto passado às tools server-side (resolvido pelo orquestrador). */
export interface ToolContext {
  /** Arquivos de entrada do run (a tool decide quais usar). */
  inputPaths: string[];
}

export interface ServerTool {
  def: Anthropic.Tool;
  run(input: Record<string, unknown>, ctx: ToolContext): unknown;
}

/** Executa um script Python (sidecar) e devolve o JSON do stdout. */
function runPython(script: string, args: string[]): unknown {
  const py = resolvePythonBin();
  const res = spawnSync(py, [path.join(TOOLS_DIR, script), ...args], {
    encoding: "utf-8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) {
    throw new Error(`Python sidecar "${script}" falhou (status ${res.status}): ${res.stderr || res.stdout}`);
  }
  const parsed = JSON.parse(res.stdout);
  if (parsed && typeof parsed === "object" && "error" in parsed) {
    throw new Error(`Python sidecar "${script}" retornou erro: ${(parsed as { error: string }).error}`);
  }
  return parsed;
}

/**
 * Tool genérica: extrai tabelas do(s) PDF(s) do run e devolve, por linha, a
 * cor RGB dominante da coluna âncora. Não interpreta a cor — quem mapeia
 * (ex.: vermelho = vendido) é a skill.
 */
const extractPdfTableWithColors: ServerTool = {
  def: {
    name: "extract_pdf_table_with_colors",
    description:
      "Extrai tabelas do PDF anexado e, para cada linha, retorna a cor RGB dominante da coluna âncora. " +
      "Use quando o status da unidade é codificado pela cor do texto (ex.: vermelho = vendido). " +
      "Retorna { tables: [{ page, header, rows: [{ cells, anchor_color }] }] }.",
    input_schema: {
      type: "object" as const,
      properties: {
        color_anchor_column_keyword: {
          type: "string",
          description: "Nome da coluna cuja cor define a cor/status da linha (ex.: 'APTO').",
        },
      },
      required: [],
    },
  },
  run(input, ctx) {
    const anchor = typeof input?.color_anchor_column_keyword === "string"
      ? input.color_anchor_column_keyword
      : undefined;

    const pdfs = ctx.inputPaths.filter((p) => p.toLowerCase().endsWith(".pdf"));
    if (pdfs.length === 0) {
      throw new Error("extract_pdf_table_with_colors: nenhum PDF nos inputs do run.");
    }

    const tables: unknown[] = [];
    for (const pdf of pdfs) {
      const args = ["--pdf", pdf];
      if (anchor) args.push("--anchor-keyword", anchor);
      const out = runPython("pdf_colors.py", args) as { tables?: unknown[] };
      for (const t of out.tables ?? []) tables.push(t);
    }
    return { tables };
  },
};

export const SERVER_TOOLS: Record<string, ServerTool> = {
  extract_pdf_table_with_colors: extractPdfTableWithColors,
};

export function resolveServerTools(names: string[] = []): ServerTool[] {
  return names.map((n) => {
    const t = SERVER_TOOLS[n];
    if (!t) throw new Error(`Tool server-side desconhecida: "${n}". Registradas: ${Object.keys(SERVER_TOOLS).join(", ")}.`);
    return t;
  });
}
