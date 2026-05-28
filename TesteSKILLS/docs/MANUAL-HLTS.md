# Manual — Rodar as tabelas HLTS (PDF multi-torre)

A HLTS manda **um PDF por empreendimento**, com **várias torres** (1 página por torre) e
páginas visuais (capa/mapa/disclaimer) no meio. O runner manda o PDF inteiro como `document`
block; a skill `hlts-tabela` lê as páginas tabulares, ignora as visuais, pega a torre do título
da página (`bloco`), usa a coluna **TABELA ASSOCIATIVO** como `valor` e marca tudo como
`Disponível`.

> PDF vetorial → rota de leitura nativa (document block). Sem OCR, sem `image` block, sem tool
> nova. `bloco` = número da torre (ex.: "VALORES TORRE 03" → `bloco: 3`; "TORRE O2" → `2`).

## Pré-requisitos (uma vez)

```powershell
npm install
Copy-Item .env.example .env   # preencha ANTHROPIC_API_KEY
```

## Comandos prontos — por empreendimento

Atalhos de conveniência já apontam para os 2 PDFs mapeados:

```powershell
# Union Landscape — 15 unidades (Torres 3 e 4), soma R$ 4.493.030,00
npm run extract -- --construtora hlts-landscape

# Union Vereda — 220 unidades (Torres 2, 4 e 5), soma R$ 66.948.520,00
npm run extract -- --construtora hlts-vereda
```

Atalho genérico `hlts` (qualquer PDF da HLTS via `--input`, 1 por execução):

```powershell
# TABELA UNION LANDSCAPE.cdr
npm run extract -- --construtora hlts --input "TabelasHLTS/193ed996-d7a8-4ecc-ab39-0414eaa84ccb.pdf"
# TABELA UNION VEREDA.cdr
npm run extract -- --construtora hlts --input "TabelasHLTS/5069b402-7673-4d01-b3af-c59ca744b697.pdf"
```

## O que conferir na saída (validação manual)

| Caso | Esperado |
|---|---|
| Landscape | 15 unidades, `bloco` ∈ {3, 4}, todas `Disponível`; soma = **R$ 4.493.030,00** |
| Landscape, apto 601 / Torre 3 | `valor: 293140.00` (valida normalização de `"2 93.140,00"`) |
| Vereda | 220 unidades, `bloco` ∈ {2, 4, 5}; soma = **R$ 66.948.520,00** |
| Vereda Torre 02 vs Torre 04 | mesmas 88 unidades e mesmos valores (idêntico **intencional**) |
| Vereda térreo (Torre 02) | finais `"1"` a `"8"` (um dígito, não `"01"`–`"08"`) |

> Os PDFs UUID em `TabelasHLTS/`: `193ed996-…` = Union Landscape · `5069b402-…` = Union Vereda.

## Comparação automática (quando houver ground truth)

Ainda **não há `expected.json`** para HLTS (a serem fornecidos). Quando tiver os JSONs:

1. Salve em `fixtures/hlts/hlts-union-landscape.json` e `fixtures/hlts/hlts-union-vereda.json`
   (schema canônico `{descricao, bloco, status, valor}`).
2. Rode com `--expected`:
   ```powershell
   npm run extract -- --construtora hlts-vereda --expected fixtures/hlts/hlts-union-vereda.json
   ```
   O bloco `COMPARAÇÃO` mostra o diff por `(bloco, descricao)` com valor exato; `✅ idêntico`
   = bateu.

### Teste de injeção de falha (depois que houver fixture)
Na skill `skills/hlts-tabela.md`, troque a coluna do `valor` para `TABELA INVESTIDOR`, rode com
`--expected` → a comparação deve falhar em todas as unidades. **Reverta depois.**

## Adicionar outro PDF da HLTS

- Rápido: `npm run extract -- --construtora hlts --input "caminho/arquivo.pdf"`.
- Atalho fixo: registre em [`src/construtoras.ts`](../src/construtoras.ts) uma entrada nova
  (`skill: skill("hlts-tabela.md")`, `inputs: [tabelaHlts("<arquivo>.pdf")]`).
