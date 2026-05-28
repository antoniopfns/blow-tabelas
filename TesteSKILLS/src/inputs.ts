import path from "path";
import type Anthropic from "@anthropic-ai/sdk";
import { readFileAsBase64, readTextFile } from "./utils.js";
import { readXlsxAsTsv } from "./xlsxLoader.js";

/**
 * Converte os arquivos de entrada em content blocks da API, por extensão:
 * - .pdf            → `document` block (base64, visão multimodal nativa)
 * - .xlsx / .xls    → bloco de texto com a planilha serializada em TSV
 * - .csv/.tsv/.txt/.md → bloco de texto cru
 *
 * Vários arquivos vão JUNTOS na mesma chamada (ex.: tabela + espelho).
 * Genérico: nada aqui é específico de construtora.
 */
export function buildInputBlocks(
  inputPaths: string[]
): Anthropic.ContentBlockParam[] {
  const blocks: Anthropic.ContentBlockParam[] = [];

  for (const p of inputPaths) {
    const ext = path.extname(p).toLowerCase();

    if (ext === ".pdf") {
      blocks.push({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: readFileAsBase64(p),
        },
      } as Anthropic.ContentBlockParam);
    } else if (ext === ".xlsx" || ext === ".xls") {
      const tsv = readXlsxAsTsv(p);
      blocks.push({
        type: "text",
        text: `Planilha "${path.basename(p)}" (convertida para TSV; primeira linha = cabeçalho):\n\n${tsv}`,
      });
    } else if ([".csv", ".tsv", ".txt", ".md"].includes(ext)) {
      blocks.push({
        type: "text",
        text: `Arquivo "${path.basename(p)}":\n\n${readTextFile(p)}`,
      });
    } else {
      throw new Error(
        `Tipo de arquivo não suportado: ${p} (extensão "${ext || "—"}"). Use .pdf, .xlsx, .csv, .tsv, .txt ou .md.`
      );
    }
  }

  return blocks;
}
