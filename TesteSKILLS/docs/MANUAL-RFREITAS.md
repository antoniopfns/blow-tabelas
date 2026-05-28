# Manual — Rodar a tabela RFREITAS (status por cor de texto)

O PDF da R.Freitas (SOHO Exclusive) **não tem coluna de status** — o status vem da **cor do
texto**: preto = Disponível, vermelho = Vendido. Confiar no modelo "ver" cor em tabela densa é
instável, então usamos uma **tool Python determinística** (`extract_pdf_table_with_colors`,
via pdfplumber) que lê a cor RGB embutida; a skill `rfreitas-tabela` mapeia cor → status.

> Fluxo: o runner roda um **loop de tool-use** — o modelo chama `extract_pdf_table_with_colors`,
> o runner executa o Python (`tools/pdf_colors.py`) e devolve as cores, e o modelo emite via
> `emit_unidades`. Tudo numa única invocação do `npm run extract`.

## Pré-requisitos (uma vez)

```powershell
npm install
Copy-Item .env.example .env            # preencha ANTHROPIC_API_KEY
py -m pip install -r tools/requirements.txt   # instala pdfplumber (tool Python)
```

> O bridge usa o launcher **`py`** no Windows (ou `python3`/`python`; sobrescreva com a env
> `PYTHON_BIN` se precisar).

## Comando pronto

```powershell
# SOHO Exclusive — extrai (tool de cor) + compara com o ground truth
npm run extract -- --construtora rfreitas
```

O atalho `rfreitas` já aponta para o PDF (`TabelaRFREITAS/`), a skill, a tool e o
`expected.json`. Esperado: **38 unidades** Disponível, `bloco: null`, soma **R$ 52.718.200,00**,
e `COMPARAÇÃO → ✅ idêntico`.

### Testar a tool Python isolada

```powershell
py tools/pdf_colors.py --pdf "TabelaRFREITAS/3b77aba8-722a-40f1-ac6a-3f851036bcef.pdf" --anchor-keyword APTO
```
Retorna 2 tabelas; cada row tem `cells` + `anchor_color` (`[0,0,0]` preto / `[1,0,0]` vermelho).

## O que conferir

| Caso | Esperado |
|---|---|
| Total canônico | 38 Disponível (Vendidos descartados no `toCanonical`), todos `bloco: null` |
| Soma | **R$ 52.718.200,00** |
| APTO 301 (preto) | `{descricao:"301", bloco:null, status:"Disponível", valor:903900}` |
| APTO 1603 (preto) | `valor: 1467900` |
| APTO 401 (vermelho) | **não** aparece no canônico (é Vendido) |
| Rodapé "UNIDADE AUTÔNOMA…" | descartado (APTO não-numérico) |

## Comparação automática

Já há fixture (`fixtures/rfreitas/rfreitas-soho.json`, gerado de forma determinística pela
própria tool e cruzado com os totais publicados). O `--construtora rfreitas` já usa esse
`expected.json`. Para regenerá-lo (se o PDF mudar):

```powershell
npx tsx scripts/gen-rfreitas-fixture.ts
```

### Teste de injeção de falha (critério 9)
Na skill `skills/rfreitas-tabela.md`, inverta o mapa (`[1,0,0]` → "Disponível"). Rode
`--construtora rfreitas` → a comparação deve quebrar (46 unidades extras, 0 das originais).
**Reverta depois.**

## A tool é genérica (reutilizável)

`extract_pdf_table_with_colors` **não** sabe que vermelho = vendido — só devolve o RGB. Outra
construtora que use cor de texto como sinal reaproveita a tool com um mapa diferente na própria
skill (e `color_anchor_column_keyword` apontando para a coluna âncora dela).
