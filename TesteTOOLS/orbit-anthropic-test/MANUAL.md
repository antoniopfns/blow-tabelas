# Manual de Execução dos Testes — orbit-anthropic-test

Este manual descreve passo a passo como preparar o ambiente, executar cada modo de teste e interpretar os resultados.

---

## Índice

1. [Pré-requisitos](#1-pré-requisitos)
2. [Instalação](#2-instalação)
3. [Configuração da API Key](#3-configuração-da-api-key)
4. [Preparação dos PDFs](#4-preparação-dos-pdfs)
5. [Execução dos testes](#5-execução-dos-testes)
   - [5.1 Teste sem tools](#51-teste-sem-tools-modo-no-tools)
   - [5.2 Teste com tools](#52-teste-com-tools-modo-tools)
   - [5.3 Ambos os modos + comparação](#53-ambos-os-modos--comparação-modo-both)
   - [5.4 Opções avançadas](#54-opções-avançadas)
6. [Leitura da saída no terminal](#6-leitura-da-saída-no-terminal)
7. [Arquivos de output](#7-arquivos-de-output)
8. [Critérios de validação](#8-critérios-de-validação)
9. [Diagnóstico de erros comuns](#9-diagnóstico-de-erros-comuns)
10. [Referência rápida](#10-referência-rápida)

---

## 1. Pré-requisitos

Antes de começar, confirme que você tem:

| Requisito | Versão mínima | Como verificar |
|-----------|--------------|----------------|
| Node.js | 18+ | `node --version` |
| npm | 9+ | `npm --version` |
| Chave de API Anthropic | — | [console.anthropic.com](https://console.anthropic.com) |
| PDF da tabela de preços ORBIT | — | Fornecido pela BILD |
| PDF do espelho visual ORBIT | — | Fornecido pela BILD |
| Python 3.10+ (análise de cor) | opcional | `py --version` |
| Tesseract OCR (análise de cor) | opcional | `tesseract --version` |

---

## 2. Instalação

Entre na pasta do projeto e instale as dependências:

```bash
cd orbit-anthropic-test
npm install
```

Saída esperada:

```
added 10 packages, and audited 11 packages in Xs
found 0 vulnerabilities
```

### 2.1 Pré-processamento + Análise de cor (Python) — recomendados

Dois pipelines Python entram **antes** e **depois** da chamada à API:

- **Antes** — `tools/stitch_espelho.py` junta as páginas do espelho num PDF de uma página
  só (vetorial, ~200 KB), eliminando as quebras de página que cortavam quadrados ao meio.
  Resultado: o Claude lê o espelho continuamente e gera contagens mais alinhadas com a
  realidade; o opencv também roda em cima desse PDF.
- **Depois** — `tools/color_analysis.py` lê a **cor real** dos quadrados do espelho
  (opencv) e sobrescreve só o campo `status`. `descricao`/`valor`/PAV/área **não** passam
  por aqui — continuam vindo do fluxo do Claude.

```bash
py -m pip install -r tools/requirements.txt        # PyMuPDF, opencv, numpy, Pillow, pytesseract
winget install UB-Mannheim.TesseractOCR            # binário do Tesseract (Windows)
```

- O sidecar localiza o Tesseract automaticamente nos caminhos padrão do Windows
  (`C:\Program Files\Tesseract-OCR\`). Em outro local, defina `TESSERACT_CMD` no `.env`.
- Para escolher o interpretador Python, defina `PYTHON_BIN` no `.env` (default no Windows: `py`).
- **Fallback seguro:** se faltar Python/Tesseract, o teste não quebra — emite aviso e
  segue com o espelho original e o `status` do Claude. Para desligar de propósito:
  `--no-stitch-espelho` (desliga o pré-proc.) e/ou `--no-analise-cor` (desliga o override).

**Stitch do espelho** (`tools/stitch_espelho.py`):
1. detecta a extensão vertical de conteúdo de cada página (qualquer pixel não-branco,
   incluindo PRETO para não cortar quadrados Vendidos);
2. usa `show_pdf_page` com clip para copiar cada página vetorialmente para um PDF de uma
   página só — preserva qualidade e mantém o arquivo pequeno;
3. cacheia em `outputs/espelho-stitched.pdf`; regenera só se o `input/espelho.pdf` for
   mais novo.

**Análise de cor** (`tools/color_analysis.py`):
1. rasteriza o espelho (stitched) com PyMuPDF (200 dpi);
2. detecta os quadrados coloridos com máscaras HSV + contornos (opencv);
3. lê o número do apto **direto do texto vetorial do PDF** (`PyMuPDF.get_textbox`) —
   funciona mesmo quando o quadrado está cortado pela quebra de página (a metade que
   sobra ainda tem o texto na bbox). OCR (pytesseract) só é usado como **fallback**
   quando o PDF não tem texto vetorial naquela região (ex.: PDF rasterizado/escaneado);
4. classifica a cor → status (Verde=Disponível; Preto/Roxo=Vendido);
5. sobrescreve **apenas** o `status` e reporta as divergências em relação ao Claude.

> O diagnóstico retorna `numeros_via_pdf` e `numeros_via_ocr` para você acompanhar
> qual caminho foi usado. Em PDFs vetoriais (caso da ORBIT) quase tudo vai pelo PDF
> e a cobertura fica em ~100% (todos os 289 aptos).

---

## 3. Configuração da API Key

### 3.1 Criar o arquivo `.env`

```bash
cp .env.example .env
```

### 3.2 Preencher a chave

Abra `.env` e substitua o valor de `ANTHROPIC_API_KEY`:

```env
ANTHROPIC_API_KEY=sk-ant-api03-XXXXXXXXXXXXXXXXXXX
ANTHROPIC_MODEL=claude-opus-4-7
```

> **Nunca compartilhe o arquivo `.env`.** Ele não é commitado no repositório.

### 3.3 Modelos disponíveis

| Modelo | Custo | Quando usar |
|--------|-------|-------------|
| `claude-opus-4-7` | Maior | Melhor qualidade — recomendado para o teste |
| `claude-sonnet-4-6` | Médio | Alternativa mais econômica |
| `claude-haiku-4-5` | Menor | Teste rápido de conectividade |

O modelo pode ser sobrescrito por CLI a qualquer momento com `--model <nome>` sem alterar o `.env`.

---

## 4. Preparação dos PDFs

Coloque os dois PDFs na pasta `input/`:

```
orbit-anthropic-test/
└── input/
    ├── tabela.pdf     ← tabela de preços (matriz PAV × m² × TOTAL)
    └── espelho.pdf    ← espelho visual (quadrados coloridos com status)
```

> Os nomes `tabela.pdf` e `espelho.pdf` são os padrões usados nos exemplos abaixo.
> Você pode usar qualquer nome e passar o caminho via `--tabela` e `--espelho`.

### Como identificar qual PDF é qual

| PDF | Conteúdo típico | Coluna-chave |
|-----|----------------|-------------|
| Tabela de preços | Cabeçalho `Pav | m² | Entrada | MENSAIS | ... | TOTAL` | **TOTAL** |
| Espelho visual | Quadrados coloridos com número do apto e área (`Apto 918 / 30m²`) | Cor do quadrado |

---

## 5. Execução dos testes

Todos os comandos devem ser executados dentro da pasta `orbit-anthropic-test/`.

### 5.1 Teste sem tools (modo `no-tools`)

O modelo recebe os PDFs e deve retornar um array JSON em texto puro. O código faz o parse da resposta.

```bash
npm run orbit -- \
  --mode no-tools \
  --skill ./skills/orbit-tabela.md \
  --tabela ./input/tabela.pdf \
  --espelho ./input/espelho.pdf
```
powershell: npm run orbit -- --mode no-tools --skill ./skills/orbit-tabela.md --tabela ./input/tabela.pdf --espelho ./input/espelho.pdf


**O que acontece internamente:**
- Request enviado **sem** `tools` e **sem** `tool_choice`
- Modelo responde com texto contendo o array JSON
- Código extrai o texto, remove resíduos de markdown e chama `JSON.parse`
- Resultado validado com Zod e impresso no terminal
- Salvo em `outputs/no-tools.json`

---

### 5.2 Teste com tools (modo `tools`)

O modelo é forçado a chamar a tool `emit_orbit_unidades`, retornando o resultado via `tool_use.input` com schema validado.

```bash
npm run orbit -- \
  --mode tools \
  --skill ./skills/orbit-tabela.md \
  --tabela ./input/tabela.pdf \
  --espelho ./input/espelho.pdf
```

**O que acontece internamente:**
- Request enviado **com** `tools: [emit_orbit_unidades]` e `tool_choice: { type: "tool", name: "emit_orbit_unidades" }`
- Modelo é forçado a invocar a tool — sem resposta em texto livre
- Código captura o bloco `tool_use` e extrai `input.unidades`
- Resultado validado com Zod e impresso no terminal
- Log de execução (`inconsistencias`, contagens) impresso separadamente
- Salvo em `outputs/tools.json`

---

### 5.3 Ambos os modos + comparação (modo `both`)

Executa os dois modos sequencialmente e imprime uma comparação lado a lado.

```bash
npm run orbit -- \
  --mode both \
  --skill ./skills/orbit-tabela.md \
  --tabela ./input/tabela.pdf \
  --espelho ./input/espelho.pdf
```

Saída no terminal:

```
==============================
RESULTADO SEM TOOLS
==============================
[ ... array JSON ... ]

Resumo [no-tools]:
  total: 289
  Disponível: 152
  Reservado: 0
  Vendido: 137
  REVISAR_MANUALMENTE: 0

==============================
RESULTADO COM TOOLS
==============================
[ ... array JSON ... ]

Resumo [with-tools]:
  total: 289
  Disponível: 152
  Reservado: 0
  Vendido: 137
  REVISAR_MANUALMENTE: 0

==============================
COMPARAÇÃO
==============================
total_no_tools: 289
total_tools: 289
descricoes_apenas_no_tools_count: 0
descricoes_apenas_tools_count: 0
status_diferentes_count: 0
valor_diferente_count: 3
```

Salvos em `outputs/no-tools.json`, `outputs/tools.json` e `outputs/comparison.json`.

---

### 5.4 Opções avançadas

#### Usar modelo diferente

```bash
npm run orbit -- --mode both ... --model claude-sonnet-4-6
```

#### Aumentar limite de tokens (respostas longas)

A ORBIT tem ~289 unidades. Se o modelo cortar a resposta antes de terminar:

```bash
npm run orbit -- --mode both ... --max-tokens 30000
```

#### Usar PDFs em outro caminho

```bash
npm run orbit -- \
  --mode both \
  --skill ./skills/orbit-tabela.md \
  --tabela "C:/Downloads/ORBIT_tabela_maio2026.pdf" \
  --espelho "C:/Downloads/ORBIT_espelho_maio2026.pdf"
```

---

## 6. Leitura da saída no terminal

### 6.1 Estrutura de cada unidade

```json
{ "descricao": "918", "status": "Disponível", "valor": 364830.82 }
```

| Campo | Tipo | O que representa |
|-------|------|-----------------|
| `descricao` | string | Número do apartamento conforme aparece no espelho |
| `status` | string | `Disponível`, `Reservado`, `Vendido` ou `REVISAR_MANUALMENTE` |
| `valor` | number | Valor da coluna TOTAL da tabela, como float |

### 6.2 Resumo por status

Impresso após cada modo:

```
Resumo [no-tools]:
  total: 289
  Disponível: 152
  Reservado: 0
  Vendido: 137
  REVISAR_MANUALMENTE: 0
```

### 6.3 Seção de comparação

| Campo | Significado |
|-------|-------------|
| `descricoes_apenas_no_tools_count` | Unidades presentes só no modo sem tools (modelo inventou ou o outro perdeu) |
| `descricoes_apenas_tools_count` | Unidades presentes só no modo com tools |
| `status_diferentes_count` | Unidades onde os dois modos discordam no status |
| `valor_diferente_count` | Unidades onde os dois modos discordam no valor (diferença > R$ 0,01) |

---

## 7. Arquivos de output

Após cada execução, os resultados são salvos automaticamente:

| Arquivo | Conteúdo | Criado quando |
|---------|----------|---------------|
| `outputs/no-tools.json` | Array de unidades — modo sem tools | `--mode no-tools` ou `both` |
| `outputs/tools.json` | Array de unidades — modo com tools | `--mode tools` ou `both` |
| `outputs/comparison.json` | Objeto de comparação entre os dois modos | `--mode both` |

A pasta `outputs/` é criada automaticamente se não existir.

---

## 8. Critérios de validação

O código roda estas verificações automaticamente após receber a resposta:

| # | Verificação | O que indica se falhar |
|---|------------|----------------------|
| 1 | Resultado é um array | Resposta fora do formato esperado |
| 2 | Cada item tem `descricao`, `status`, `valor` | Schema incompleto |
| 3 | `descricao` é string não vazia | Modelo retornou campo vazio |
| 4 | `status` está no enum permitido | Modelo usou status bruto (ex: "Livre") |
| 5 | `valor` é number | Modelo retornou string como valor |
| 6 | Nenhuma unidade tem `descricao` contendo "Loja" | Loja 1 não foi ignorada |
| 7 | Menor valor positivo > 100.000 | Coluna errada usada (ex: Entrada) |

Falhas na validação geram `⚠️` no terminal mas **não** interrompem a execução — o objetivo é observar o comportamento do modelo, não mascarar erros.

### Referência de valores esperados (espelho Maio/2026)

| Métrica | Valor esperado |
|---------|---------------|
| Total de unidades | ~289 |
| Disponível | ~152 |
| Vendido | ~137 (Vendida + Permutante) |
| Reservado | 0 |
| REVISAR_MANUALMENTE | 0 (idealmente) |
| Menor valor positivo | > R$ 100.000 |
| Loja 1 no array | ausente |

---

## 9. Diagnóstico de erros comuns

### Erro: `ANTHROPIC_API_KEY não definida`

```
Error: ANTHROPIC_API_KEY não definida. Copie .env.example para .env e preencha a chave.
```

**Solução:** Execute `cp .env.example .env` e preencha a chave em `.env`.

---

### Erro: `Arquivo não encontrado`

```
Error: Arquivo não encontrado: ./input/tabela.pdf
```

**Solução:** Confirme que os PDFs estão em `input/` com os nomes corretos, ou ajuste os caminhos via `--tabela` e `--espelho`.

---

### Erro: `[no-tools] Falha no parse da resposta`

O modelo retornou algo que não é JSON válido (por exemplo, começou a responder em texto livre).

**Diagnóstico:** O texto cru retornado é impresso no terminal logo após o erro.

**Soluções:**
- Tente com `--model claude-opus-4-7` (modelo mais capaz)
- Aumente `--max-tokens` — a resposta pode ter sido cortada
- Verifique se a skill em `--skill` está apontando para o arquivo correto

---

### Erro: `[with-tools] A tool emit_orbit_unidades não foi invocada`

O modelo ignorou a instrução de tool_choice e respondeu em texto livre.

**Diagnóstico:** O conteúdo retornado é impresso no terminal.

**Soluções:**
- Tente com `--model claude-opus-4-7`
- Aumente `--max-tokens`

---

### Aviso: `⚠️ Menor valor positivo = X — provavelmente coluna errada`

O modelo associou valores de uma coluna de parcelas (Entrada, MENSAIS, etc.) em vez da coluna TOTAL.

**O que observar no array:** Se os valores estão na ordem de R$ 20.000–80.000, a coluna errada foi usada. Valores corretos estão acima de R$ 300.000 para a ORBIT.

---

### Aviso: `⚠️ Loja 1 presente no resultado`

O modelo incluiu a Loja 1 (térreo) no array, que deveria ser ignorada.

---

### Resultado com unidades inventadas (`1213`–`1218`, `1001`, etc.)

O modelo aplicou a lógica errada (tratou a tabela como lista sequencial em vez de matriz por PAV×área). Isso é um erro semântico do modelo — as validações do código não pegam esse caso.

**O que verificar manualmente:** O PAV 12 tem apenas finais 01–12. O PAV 10 tem apenas os finais 02–08. Se aparecerem outros, o modelo se confundiu.

---

### Timeout ou corte da resposta (`stop_reason: "max_tokens"`)

Aumente o limite:

```bash
npm run orbit -- --mode both ... --max-tokens 32000
```

---

## 10. Referência rápida

```bash
# Setup inicial
npm install
cp .env.example .env
# editar .env com ANTHROPIC_API_KEY

# Colocar PDFs
# input/tabela.pdf
# input/espelho.pdf

# Rodar modo sem tools
npm run orbit -- --mode no-tools --skill ./skills/orbit-tabela.md --tabela ./input/tabela.pdf --espelho ./input/espelho.pdf

# Rodar modo com tools
npm run orbit -- --mode tools --skill ./skills/orbit-tabela.md --tabela ./input/tabela.pdf --espelho ./input/espelho.pdf

# Rodar ambos + comparação (recomendado)
npm run orbit -- --mode both --skill ./skills/orbit-tabela.md --tabela ./input/tabela.pdf --espelho ./input/espelho.pdf

# Com modelo alternativo
npm run orbit -- --mode both ... --model claude-sonnet-4-6

# Com mais tokens
npm run orbit -- --mode both ... --max-tokens 30000
```
