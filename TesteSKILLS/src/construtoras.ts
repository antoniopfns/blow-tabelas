import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** Raiz do projeto — útil para montar os caminhos das entradas do registro. */
export const ROOT = path.resolve(__dirname, "..");

export interface Construtora {
  /** Caminho do markdown da skill desta construtora. */
  skill: string;
  /** PDF(s) de entrada — enviados JUNTOS numa única chamada (ex.: tabela + espelho). */
  inputs: string[];
  /** (Opcional) expected.json de referência — usado pela comparação básica. */
  expected?: string;
  /**
   * (Futuro) tools/sidecars Python específicos desta construtora, no padrão do
   * orbit (script chamado como pré/pós-processamento). Ponto de extensão — ainda
   * não implementado; entra junto com a construtora correspondente.
   */
  tools?: string[];
}

const skill = (nome: string) => path.join(ROOT, "skills", nome);
const tabelaCastor = (arquivo: string) => path.join(ROOT, "TabelasCASTOR", arquivo);
const fixtureCastor = (nome: string) => path.join(ROOT, "fixtures", "castor", nome);
const tabelaRiva = (arquivo: string) => path.join(ROOT, "TabelaRIVA", arquivo);
const tabelaHlts = (arquivo: string) => path.join(ROOT, "TabelasHLTS", arquivo);
const tabelaRfreitas = (arquivo: string) => path.join(ROOT, "TabelaRFREITAS", arquivo);
const fixtureRfreitas = (nome: string) => path.join(ROOT, "fixtures", "rfreitas", nome);

/**
 * Registro de construtoras/empreendimentos, para o atalho `--construtora <nome>`.
 *
 * CASTOR: todas as tabelas usam a mesma skill (`castor-tabela`) — cada entrada é um
 * empreendimento (mapeado a partir do nome do arquivo, que é um UUID). O nome do
 * empreendimento é só a identidade do arquivo; NÃO vai para o campo `bloco`.
 */
export const CONSTRUTORAS: Record<string, Construtora> = {
  narducci: {
    skill: skill("castor-tabela.md"),
    inputs: [tabelaCastor("2be47ae8-41f9-4880-87de-26b3b209f979 (1).pdf")],
    expected: fixtureCastor("narducci.json"),
  },
  sorrento: {
    skill: skill("castor-tabela.md"),
    inputs: [tabelaCastor("6c1c4ff8-1118-48b8-8e8e-c1d2d8a61757.pdf")],
    expected: fixtureCastor("sorrento.json"),
  },
  montparnasse: {
    skill: skill("castor-tabela.md"),
    inputs: [tabelaCastor("76c0429d-d233-45e2-b42c-41ab31da8b8c.pdf")],
    expected: fixtureCastor("montparnasse.json"),
  },

  // RIVA: XLSX único consolidado com 13 empreendimentos. Qual empreendimento
  // extrair vem via --empreendimento (não fixo aqui). O expected.json também
  // depende do empreendimento, então passe --expected manualmente (ver
  // docs/MANUAL-RIVA.md e fixtures/riva/).
  riva: {
    skill: skill("riva-tabela.md"),
    inputs: [tabelaRiva("TABELA RIVA MAIO_2026.xlsx")],
  },

  // HLTS: PDF vetorial, 1 empreendimento por arquivo, N torres (1 página por
  // torre). bloco = número da torre. Atalho genérico (PDF via --input) +
  // atalhos de conveniência para os 2 PDFs já mapeados.
  hlts: {
    skill: skill("hlts-tabela.md"),
    inputs: [], // PDF passado via --input (1 por execução)
  },
  "hlts-landscape": {
    // TABELA UNION LANDSCAPE.cdr — 15 un. (Torres 3, 4)
    skill: skill("hlts-tabela.md"),
    inputs: [tabelaHlts("193ed996-d7a8-4ecc-ab39-0414eaa84ccb.pdf")],
  },
  "hlts-vereda": {
    // TABELA UNION VEREDA.cdr — 220 un. (Torres 2, 4, 5)
    skill: skill("hlts-tabela.md"),
    inputs: [tabelaHlts("5069b402-7673-4d01-b3af-c59ca744b697.pdf")],
  },

  // RFREITAS (SOHO Exclusive): status codificado pela COR do texto (preto =
  // Disponível, vermelho = Vendido). Usa a tool genérica extract_pdf_table_with_colors
  // (Python/pdfplumber) para ler a cor RGB de forma determinística; a skill mapeia.
  rfreitas: {
    skill: skill("rfreitas-tabela.md"),
    inputs: [tabelaRfreitas("3b77aba8-722a-40f1-ac6a-3f851036bcef.pdf")],
    expected: fixtureRfreitas("rfreitas-soho.json"),
    tools: ["extract_pdf_table_with_colors"],
  },
};

export function getConstrutora(nome: string): Construtora {
  const c = CONSTRUTORAS[nome];
  if (!c) {
    const disponiveis = Object.keys(CONSTRUTORAS);
    throw new Error(
      `Construtora "${nome}" não registrada em src/construtoras.ts. ` +
        (disponiveis.length
          ? `Disponíveis: ${disponiveis.join(", ")}.`
          : "Nenhuma registrada ainda — registre uma ou use --skill + --input.")
    );
  }
  return c;
}
