# Blow — Runner de Extração de Tabelas

Runner enxuto em TypeScript que roda uma **skill** de extração contra um ou mais **PDFs** de
tabela de vendas imobiliárias e **imprime o JSON canônico** para validação manual. Opcionalmente,
faz uma **comparação básica** contra um `expected.json` de referência.

Espelhado no protótipo `TesteTOOLS/orbit-anthropic-test` (mesmo padrão de `tool_use` forçada +
skill `.md`), porém simplificado e direcionado ao objetivo.

## Formato de saída (canônico)

```json
[
  { "descricao": "101", "bloco": null, "status": "Disponível", "valor": 871514.40 },
  { "descricao": "1702", "bloco": 1, "status": "Reservado", "valor": 1203430.00 }
]
```

Apenas `"Disponível"` e `"Reservado"` saem no JSON final — **"Vendido"/indisponíveis são
descartados** (o modelo ainda os classifica, mas o runner filtra).

## Setup (uma vez)

```powershell
npm install
Copy-Item .env.example .env   # edite e preencha ANTHROPIC_API_KEY
```

## Rodar

```powershell
# Skill + um PDF
npm run extract -- --skill skills/_template.md --input input/tabela.pdf

# Tabela + espelho (vão JUNTOS numa única chamada, para o modelo cruzar os dados)
npm run extract -- --skill skills/minha-construtora.md --input input/tabela.pdf --input input/espelho.pdf

# Com comparação básica contra uma saída de referência
npm run extract -- --skill skills/minha-construtora.md --input input/tabela.pdf --expected outputs/esperado.json

# Atalho por construtora registrada (ver "Adicionar uma construtora")
npm run extract -- --construtora orbit
```

### Opções

| Flag | Descrição |
|---|---|
| `--skill <path>` | Markdown da skill (system prompt). Obrigatório se não usar `--construtora`. |
| `--input <path>` | PDF de entrada. **Repetível** — vários `--input` vão na mesma chamada. |
| `--expected <path>` | `expected.json` de referência; ativa a comparação básica. |
| `--construtora <nome>` | Atalho que lê skill+inputs de `src/construtoras.ts`. |
| `--model <model>` | Modelo Anthropic. Padrão: `claude-sonnet-4-6` (ou `ANTHROPIC_MODEL`). |
| `--max-tokens <n>` | Tokens de saída. Padrão: `16000`. |
| `--out <path>` | Onde salvar o JSON canônico. Padrão: `outputs/resultado.json`. |

A saída sempre é impressa e salva em `outputs/`. Com `--expected`, a comparação também é
impressa e salva em `outputs/comparacao.json`.

## Adicionar uma construtora

1. **Skill:** crie `skills/<construtora>.md` (copie de [`skills/_template.md`](skills/_template.md)
   e ajuste ao layout específico).
2. **PDFs:** coloque os arquivos em `input/` (essa pasta é **gitignored** — PDFs reais podem
   conter PII e não devem ser versionados).
3. **Rodar:** aponte `--skill` + `--input`, ou registre um atalho em
   [`src/construtoras.ts`](src/construtoras.ts):
   ```ts
   export const CONSTRUTORAS: Record<string, Construtora> = {
     orbit: {
       skill: path.join(ROOT, "skills", "orbit-tabela.md"),
       inputs: [
         path.join(ROOT, "input", "orbit-tabela.pdf"),
         path.join(ROOT, "input", "orbit-espelho.pdf"),
       ],
     },
   };
   ```
4. **Validar:** confira o JSON impresso contra a tabela na mão. Quando estiver correto, congele-o
   como `expected.json` e use `--expected` nos próximos runs para pegar regressões.

### Tools por construtora (futuro)

Tools/sidecars Python específicos (no padrão do `color_analysis.py` do orbit) entram via o campo
`tools?` em `src/construtoras.ts` — ponto de extensão já previsto, ainda não implementado. Entram
junto com a construtora que precisar deles.

## Interpretar uma falha

- **`A tool emit_unidades não foi invocada`** → o modelo não produziu saída estruturada (skill
  confusa ou PDF ilegível). O conteúdo bruto retornado é logado para inspeção.
- **Erro de validação (Zod)** → a tool retornou um campo fora do schema (ex.: `valor` não
  numérico). A mensagem aponta o campo.
- **Comparação com divergências** → o bloco `COMPARAÇÃO` lista as `descricoes` faltantes/extras e
  cada `status`/`valor` divergente (valor comparado **exato, centavo a centavo**).
- **`Arquivo não encontrado`** → caminho de skill/PDF errado.
- **`ANTHROPIC_API_KEY não definida`** → falta o `.env`.

## Estrutura

```
src/
├── index.ts          # CLI (commander): orquestra e imprime
├── anthropicClient.ts# cliente Anthropic + modelo padrão
├── schemas.ts        # Zod: Unidade {descricao, bloco, status, valor}
├── extract.ts        # runExtraction(): tool_use forçada em emit_unidades
├── output.ts         # toCanonical(): filtra Disponível/Reservado + ordena
├── compare.ts        # comparação básica vs expected.json
└── construtoras.ts   # registro opcional de construtoras (atalho)
skills/               # skills .md (uma por construtora) — _template.md de base
input/                # PDFs locais (gitignored)
outputs/              # JSON gerado (gitignored)
```
