import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";

/**
 * Lê um .xlsx e serializa a(s) sheet(s) como TSV (texto), para enviar à API
 * como bloco de texto. A API "lê" o conteúdo e a skill faz o filtro/matching
 * (não pré-filtramos nada em TS).
 *
 * Genérico — qualquer construtora que mande XLSX usa. Motivo de não enviar o
 * .xlsx como `document` block base64: a Messages API só aceita PDF e texto
 * como documento legível; XLSX retornaria erro de media type.
 */
export function readXlsxAsTsv(filePath: string): string {
  const wb = XLSX.read(readFileSync(filePath), { type: "buffer" });
  const partes: string[] = [];
  for (const nome of wb.SheetNames) {
    const sheet = wb.Sheets[nome];
    const tsv = XLSX.utils.sheet_to_csv(sheet, { FS: "\t", blankrows: false });
    partes.push(
      wb.SheetNames.length > 1 ? `# Sheet: ${nome}\n${tsv}` : tsv
    );
  }
  return partes.join("\n\n");
}
