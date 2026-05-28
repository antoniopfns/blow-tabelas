# Manual — Rodar as tabelas CASTOR

Comandos prontos para extrair as tabelas da incorporadora **CASTOR** com o runner. Os 3
empreendimentos (Narducci, Sorrento, Montparnasse) já estão registrados em
[`src/construtoras.ts`](../src/construtoras.ts), apontando para a skill `castor-tabela`, o PDF
em `TabelasCASTOR/` e o `expected.json` de referência em `fixtures/castor/`.

> **Por que funciona em CASTOR:** os PDFs são scans (imagem-only, 200 DPI). O runner **sempre**
> envia o PDF como `document` block → **visão multimodal nativa** da API, que é a única rota
> correta para esses scans. Não há OCR, nem `image` block, nem render em Python.

## Pré-requisitos (uma vez)

```powershell
npm install
Copy-Item .env.example .env   # edite e preencha ANTHROPIC_API_KEY
```

## Comandos prontos — por empreendimento

Cada comando roda a extração, **imprime o JSON canônico** e **compara automaticamente** com o
ground truth (o `expected.json` registrado), mostrando o diff por `descricao` (valor exato).

### Narducci (15 disponíveis · soma R$ 22.855.683,17)
```powershell
npm run extract -- --construtora narducci
```

### Sorrento (4 disponíveis · soma R$ 10.751.905,60)
```powershell
npm run extract -- --construtora sorrento
```

### Montparnasse (2 disponíveis · soma R$ 10.325.340,73)
```powershell
npm run extract -- --construtora montparnasse
```

> Dica: para usar outro modelo (ex.: comparar Opus), acrescente `--model claude-opus-4-7`.
> A saída de cada run é salva em `outputs/resultado.json` e o diff em `outputs/comparacao.json`.

## Rodar sem comparar (só imprimir)

Se quiser só ver o JSON sem o diff, aponte skill + PDF direto (sem `--construtora`):

```powershell
npm run extract -- --skill skills/castor-tabela.md --input "TabelasCASTOR/6c1c4ff8-1118-48b8-8e8e-c1d2d8a61757.pdf"
```

## Como ler o resultado

- **Bloco `RESULTADO (JSON canônico)`** — a lista `[{descricao, bloco, status, valor}]`, só
  `Disponível`/`Reservado` (Vendidos descartados). Em CASTOR, `bloco` é sempre `null`.
- **Bloco `COMPARAÇÃO`** — `só no atual` / `só no esperado` (unidades faltando/sobrando),
  `status difere` e `valor difere` (comparado **exato, centavo a centavo**). `✅ idêntico` = bateu
  com o ground truth.

### Teste de injeção de falha (validar que a comparação pega erro)
Edite um `valor` em `fixtures/castor/sorrento.json` (ex.: troque 1 centavo), rode `--construtora
sorrento` e confirme que aparece em `valor difere`. Depois reverta.

## Mapeamento arquivo → empreendimento

| `--construtora` | PDF em `TabelasCASTOR/` | Ground truth |
|---|---|---|
| `narducci` | `2be47ae8-...979 (1).pdf` | `fixtures/castor/narducci.json` |
| `sorrento` | `6c1c4ff8-...757.pdf` | `fixtures/castor/sorrento.json` |
| `montparnasse` | `76c0429d-...8b8c.pdf` | `fixtures/castor/montparnasse.json` |

## Adicionar um novo empreendimento CASTOR

1. Coloque o PDF em `TabelasCASTOR/`.
2. (Opcional) Crie o `fixtures/castor/<nome>.json` com os valores conferidos na mão.
3. Registre em [`src/construtoras.ts`](../src/construtoras.ts): nova entrada com
   `skill: skill("castor-tabela.md")`, `inputs: [tabelaCastor("<arquivo>.pdf")]` e
   `expected: fixtureCastor("<nome>.json")`.
4. Rode `npm run extract -- --construtora <nome>`.

> A skill `castor-tabela` é compartilhada — só crie uma skill nova se aparecer um layout CASTOR
> diferente dos 3 já cobertos.
