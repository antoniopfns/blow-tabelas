# orbit-anthropic-test

Testa a extração da tabela de vendas do empreendimento ORBIT via Anthropic API em dois modos:

- **sem tools** — o modelo retorna JSON textual e o código faz parse
- **com tools** — o modelo retorna o resultado via `tool_use.input` usando o schema `emit_orbit_unidades`

O objetivo é comparar se tools melhoram a consistência da extração.

---

## Instalação

```bash
cd orbit-anthropic-test
npm install
```

### Pré-processamento + Análise de cor (Python) — recomendados

Dois pipelines Python rodam transparentemente (com fallback gracioso se faltar Python):

1. **Stitch do espelho** (`tools/stitch_espelho.py`): junta as páginas do espelho num PDF
   de uma página só, eliminando as quebras de página que cortavam quadrados ao meio.
   Preserva o conteúdo vetorial (cache em `outputs/espelho-stitched.pdf`, regerado se o
   input mudar). Tanto Claude quanto opencv passam a receber esse PDF "contínuo".
2. **Análise de cor** (`tools/color_analysis.py`): lê a **cor real** dos quadrados do
   espelho (opencv) e sobrescreve só o campo `status` — `descricao`/`valor` ficam
   intactos. Corrige a leitura visual de cor do modelo, que é a parte menos confiável.

Para habilitar (uma vez):

```bash
# 1. dependências Python (use "py", "python" ou "python3" conforme seu sistema)
py -m pip install -r tools/requirements.txt

# 2. Tesseract OCR (binário de sistema)
winget install UB-Mannheim.TesseractOCR        # Windows
# macOS: brew install tesseract | Linux: apt install tesseract-ocr
```

O script localiza o Tesseract automaticamente nos caminhos padrão do Windows. Se estiver
em outro lugar, defina `TESSERACT_CMD` (ou `PYTHON_BIN`) no `.env`.

Se as dependências não estiverem presentes, o teste **não quebra**: emite um aviso e segue
com o espelho original e o `status` do Claude. Para desligar explicitamente:
`--no-analise-cor` ou `--no-stitch-espelho`.

## Configuração

```bash
cp .env.example .env
# Abra .env e preencha ANTHROPIC_API_KEY
```

## Onde colocar os arquivos

```
skills/orbit-tabela.md  ← já incluído
input/tabela.pdf        ← coloque aqui o PDF da tabela de preços
input/espelho.pdf       ← coloque aqui o PDF do espelho visual
```

Consulte [input/README.md](input/README.md) para detalhes.

---

## Como rodar

### Modo sem tools

```bash
npm run orbit -- --mode no-tools --skill ./skills/orbit-tabela.md --tabela ./input/tabela.pdf --espelho ./input/espelho.pdf
```

### Modo com tools

```bash
npm run orbit -- --mode tools --skill ./skills/orbit-tabela.md --tabela ./input/tabela.pdf --espelho ./input/espelho.pdf
```

### Ambos + comparação

```bash
npm run orbit -- --mode both --skill ./skills/orbit-tabela.md --tabela ./input/tabela.pdf --espelho ./input/espelho.pdf
```

### Opções adicionais

```bash
--model claude-opus-4-7   # sobrescreve ANTHROPIC_MODEL do .env
--max-tokens 30000        # default: 50000
--no-analise-cor          # desliga a correção de status via opencv (mantém o status do Claude)
--no-stitch-espelho       # desliga o pré-processamento do espelho (envia o PDF original)
```

---

## Outputs

Os resultados são salvos em:

```
outputs/no-tools.json         # array de unidades (status já corrigido por opencv, se habilitado)
outputs/tools.json
outputs/comparison.json
outputs/cor-mapa.json          # mapa {número → status} do opencv + diagnóstico
outputs/espelho-stitched.pdf   # espelho pré-processado (cache; regerado se input mudar)
```

---

## O que observar

- **Total próximo de 289 unidades** (espelho Maio/2026, excluindo Loja 1)
- **Ausência de Loja 1** no array
- **Menor valor positivo acima de R$ 100.000** — se for menor, a coluna errada foi usada
- **Diferença entre modos** — divergências de status e valor entre sem tools e com tools
- **Valores repetidos por PAV** são esperados e corretos (apartamentos com mesma área têm o mesmo valor)
- **Unidades inventadas** como `1213`–`1218` indicam erro — PAV 12 só tem finais 01–12
- **Análise de cor (opencv)** — o relatório mostra quantos `status` foram sobrescritos e
  quantos divergiram da leitura do Claude. Divergência alta confirma que a leitura de cor
  do modelo estava errada; o `status` final vem do pixel real do espelho. `descricao` e
  `valor` nunca são alterados pela análise de cor.

---

## Critérios de aceite

| # | Critério |
|---|---------|
| 1 | Roda por CLI localmente |
| 2 | Usa a API da Anthropic |
| 3 | Lê a skill ORBIT de `skills/orbit-tabela.md` |
| 4 | Envia os dois PDFs como documentos base64 |
| 5 | Modo `no-tools`: request sem `tools` e sem `tool_choice` |
| 6 | Modo `tools`: request com `tools` e `tool_choice` forçando `emit_orbit_unidades` |
| 7 | Imprime o array JSON no terminal |
| 8 | Valida minimamente o resultado |
| 9 | Sem frontend, backend, banco ou integração Blow |
| 10 | Sem OCR local nem parsing local dos PDFs |
