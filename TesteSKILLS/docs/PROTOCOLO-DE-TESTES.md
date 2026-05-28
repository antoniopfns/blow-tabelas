# Protocolo de Testes — Runner de Extração de Tabelas (Blow / `TesteSKILLS`)

Documento único de teste, aplicável a **qualquer construtora** plugada no runner (atuais:
CASTOR, Riva, HLTS, RFREITAS — e as próximas). Define o procedimento padrão, os critérios de
aceite e como interpretar falhas. Manuais específicos por construtora ficam em `docs/MANUAL-*.md`.

---

## 1. O que o runner faz (recapitulação)

1. Carrega uma **skill** (`.md`) como *system prompt*.
2. Anexa o(s) arquivo(s) de entrada conforme o tipo:
   - **PDF** → `document` block (visão multimodal + texto nativo).
   - **XLSX** → convertido para **TSV** (SheetJS) e enviado como texto.
   - **CSV/TXT/MD** → texto cru.
3. (Opcional) Expõe **tools server-side** (Python) que o modelo pode chamar num **loop de
   tool-use** antes de finalizar (ex.: `extract_pdf_table_with_colors`).
4. O modelo termina chamando `emit_unidades`. O runner valida com Zod, aplica `toCanonical`
   (filtra para **Disponível/Reservado**, descarta o resto), imprime o JSON canônico e —
   se houver `--expected` — compara.

**Schema canônico de saída:**
```ts
{ descricao: string, bloco: number | null, status: "Disponível" | "Reservado", valor: number }
```

**Comparação:** por chave `(bloco, descricao)`; `valor` **exato (centavo a centavo)**.

---

## 2. Pré-requisitos (uma vez por máquina)

```powershell
npm install
Copy-Item .env.example .env            # preencha ANTHROPIC_API_KEY
# Só se for testar construtora com tool Python (ex.: RFREITAS):
py -m pip install -r tools/requirements.txt
```

> Bridge Python usa o launcher `py` no Windows (ou `python3`/`python`); sobrescreva com a env
> `PYTHON_BIN` se necessário. Modelo padrão: `claude-sonnet-4-6` (troque com `--model`).

---

## 3. Procedimento de teste padrão (qualquer construtora)

### Passo 0 — Posicione o arquivo
O arquivo de entrada (PDF/XLSX) fica local e **gitignored**. Os atalhos já apontam para as
pastas `TabelasCASTOR/`, `TabelaRIVA/`, `TabelasHLTS/`, `TabelaRFREITAS/`.

### Passo 1 — Rodar a extração (modo "print")
```powershell
npm run extract -- --construtora <nome> [--empreendimento "<nome>"] [--input <arquivo>]
```
Sempre imprime o bloco **`RESULTADO (JSON canônico)`** e salva em `outputs/resultado.json`.

### Passo 2 — Conferência manual (sanity checks)
Olhe o **Resumo** e o JSON. Cheque:
- **Contagem** de unidades bate com a tabela?
- **Soma** dos valores plausível? (compare com o total conhecido — ver §6)
- **`status`** só Disponível/Reservado no canônico (Vendidos somem por design)?
- **`bloco`** correto (torre/bloco real, ou `null` quando não há mapeamento)?
- **`descricao`** preserva zeros à esquerda quando existirem (ex.: `"0304"`)?
- Há **`inconsistencias`** reportadas? (torre não encontrada, cor inesperada, etc.)

### Passo 3 — Ground truth (`expected.json`)
Necessário para a comparação automática. Três formas de obter, em ordem de preferência:
1. **Gerador determinístico** (quando a fonte permite): XLSX (Riva) ou tool de cor (RFREITAS).
   ```powershell
   npx tsx scripts/gen-riva-fixtures.ts        # Riva
   npx tsx scripts/gen-rfreitas-fixture.ts     # RFREITAS
   ```
2. **Fornecido pelo Antônio** (JSON já validado): salve em `fixtures/<construtora>/<slug>.json`.
3. **Validação manual**: rode o Passo 1, confira na mão e **congele** o `outputs/resultado.json`
   como `fixtures/<construtora>/<slug>.json`.

> Fixtures versionados ficam em `fixtures/<construtora>/` (não em `outputs/`, que é gitignored).

### Passo 4 — Comparação automática
```powershell
npm run extract -- --construtora <nome> [...] --expected fixtures/<construtora>/<slug>.json
```
Leia o bloco **`COMPARAÇÃO`**: `só no atual` / `só no esperado` (faltando/sobrando), `status
difere`, `valor difere`. **`✅ idêntico`** = passou.

### Passo 5 — Teste de injeção de falha (prova que o teste pega erro)
Altere **1 valor** no `expected.json` (ou inverta uma regra na skill), rode com `--expected` e
confirme que a comparação **acusa** a divergência apontando o campo/linha. **Reverta depois.**

### Passo 6 — Typecheck (não regrediu o código)
```powershell
npx tsc --noEmit
```

---

## 4. Critérios de aceite (checklist genérico)

Uma construtora está "OK para produção" quando:

- [ ] **Contagem** de unidades canônicas == esperado.
- [ ] **Soma** de `valor` == total conhecido (exato).
- [ ] **`status`** correto (Disponível/Reservado; descartes corretos).
- [ ] **`bloco`** e **`descricao`** corretos (inclui zeros à esquerda e `null` quando aplicável).
- [ ] Casos de **retorno vazio** legítimo (`[]`) tratados sem erro + `inconsistencias` adequada.
- [ ] `--expected` → **`✅ idêntico`**.
- [ ] **Injeção de falha** detectada (Passo 5).
- [ ] `npx tsc --noEmit` passa.
- [ ] (Se usa tool Python) a tool roda isolada sem erro.

---

## 5. Modos de teste (offline vs live)

| Verificação | Como | Precisa de API? |
|---|---|---|
| Estrutura/contagem da fonte | gerador determinístico (XLSX/tool de cor) | ❌ |
| `tsc --noEmit` | typecheck | ❌ |
| Tool Python isolada | `py tools/<tool>.py ...` | ❌ |
| Extração ponta-a-ponta + comparação | `npm run extract -- --construtora ...` | ✅ (Sonnet) |

> Sempre que a fonte permitir geração determinística (XLSX, cor RGB), **gere e cruze offline**
> antes de gastar chamadas de API.

---

## 6. Matriz das construtoras atuais (comandos prontos + totais conhecidos)

### CASTOR — PDF scan (visão multimodal) · `docs/MANUAL-CASTOR.md`
```powershell
npm run extract -- --construtora narducci      # 15 un. · R$ 22.855.683,17
npm run extract -- --construtora sorrento      # 4 un.  · R$ 10.751.905,60
npm run extract -- --construtora montparnasse  # 2 un.  · R$ 10.325.340,73
```
Fixtures: `fixtures/castor/`. `bloco: null`.

### Riva — XLSX consolidado (TSV) + `--empreendimento` · `docs/MANUAL-RIVA.md`
```powershell
npm run extract -- --construtora riva --empreendimento "Ápice Home Riva"       --expected fixtures/riva/riva-apice-home-riva.json   # 68, bloco 1
npm run extract -- --construtora riva --empreendimento "Reserva dos Buritis - T2" --expected fixtures/riva/riva-reserva-dos-buritis-t2.json # 1, bloco 2
npm run extract -- --construtora riva --empreendimento "Essenza Home Riva"     --expected fixtures/riva/riva-essenza-home-riva.json # 71, blocos 1-4
```
Fixtures: `fixtures/riva/` (regenere com `npx tsx scripts/gen-riva-fixtures.ts`).
Matching de nome e filtro por torre são feitos pela **skill** (API).

### HLTS — PDF vetorial multi-torre · `docs/MANUAL-HLTS.md`
```powershell
npm run extract -- --construtora hlts-landscape   # 15 un. (torres 3,4) · R$ 4.493.030,00
npm run extract -- --construtora hlts-vereda       # 220 un. (torres 2,4,5) · R$ 66.948.520,00
```
`bloco` = número da torre. Fixtures ainda não fornecidos (validação manual por ora).

### RFREITAS — status pela COR do texto (tool Python) · `docs/MANUAL-RFREITAS.md`
```powershell
py -m pip install -r tools/requirements.txt        # uma vez
npm run extract -- --construtora rfreitas          # 38 un. · R$ 52.718.200,00
```
Usa a tool `extract_pdf_table_with_colors` no loop de tool-use. Fixture:
`fixtures/rfreitas/rfreitas-soho.json` (regenere com `npx tsx scripts/gen-rfreitas-fixture.ts`).

---

## 7. Como adicionar e testar uma nova construtora

1. **Skill:** crie `skills/<construtora>-tabela.md` (copie de `skills/_template.md`).
2. **Arquivo:** coloque o PDF/XLSX na pasta da construtora (gitignored).
3. **Registro:** em `src/construtoras.ts`, adicione uma entrada:
   ```ts
   "<nome>": {
     skill: skill("<construtora>-tabela.md"),
     inputs: [tabelaX("<arquivo>")],     // ou inputs: [] e passe via --input
     expected: fixtureX("<slug>.json"),  // opcional
     tools: ["..."],                      // opcional (tools server-side)
   }
   ```
4. **Tool nova (só se necessário):** se a particularidade exige código determinístico
   (ex.: ler cor, geometria), crie `tools/<x>.py`, registre em `src/serverTools.ts` e declare
   em `tools:` da construtora. **Particularidade interpretativa → vai na skill, não em tool.**
5. **Ground truth:** gere/forneça `fixtures/<construtora>/<slug>.json` (Passo 3).
6. **Teste:** rode o **Procedimento Padrão (§3)** e feche o **checklist (§4)**.

> Reuso: antes de criar tool nova, veja se uma existente já resolve (ex.:
> `extract_pdf_table_with_colors` serve qualquer PDF vetorial com cor de texto/fundo como sinal).

---

## 8. Interpretação de falhas (qual camada quebrou)

| Sintoma | Camada / Causa provável | O que fazer |
|---|---|---|
| `ANTHROPIC_API_KEY não definida` | ambiente | crie/preencha `.env` |
| `Arquivo não encontrado` | caminho de skill/input | confira o path no comando/registro |
| `Tipo de arquivo não suportado` | `inputs.ts` | extensão não tratada (.pdf/.xlsx/.csv/.txt/.md) |
| `Python não encontrado` / sidecar falhou | bridge/tool Python | `py -m pip install -r tools/requirements.txt`; cheque `PYTHON_BIN` |
| `A tool emit_unidades não foi invocada` / `máximo de rounds` | modelo/skill | skill ambígua ou loop sem convergir; revise a skill |
| Erro de validação Zod | saída do modelo fora do schema | a skill deixou o modelo emitir campo inválido |
| `COMPARAÇÃO` com divergências | extração ≠ ground truth | veja `valor difere`/`status difere`/faltantes; isole na skill |
| Contagem/soma erradas mas sem erro | regra da skill (coluna de valor, filtro, torre) | ajuste a skill; rode o gerador determinístico p/ comparar |

> A separação por camadas é o que permite achar a causa: **tool Python** (dado determinístico)
> vs **skill** (interpretação/mapeamento) vs **runner** (validação/comparação).

---

## 9. Resumo do fluxo (1 linha por etapa)

`setup → npm run extract (print) → conferência manual → expected.json (gerar/fornecer/congelar)
→ --expected (✅ idêntico) → injeção de falha → tsc`.
