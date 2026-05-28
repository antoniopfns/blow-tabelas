---
name: orbit-tabela
version: v1
description: >
  Use quando o usuário mencionar 'orbit-tabela' ou fornecer a tabela de vendas e o espelho
  do empreendimento ORBIT (BILD, Uberlândia). Retorna um array JSON de unidades com os campos
  descricao, status e valor — mesmo formato da skill bild-tabela. A ORBIT é um caso especial
  porque a tabela é uma matriz (PAV × área) sem coluna FINAIS, então a lógica de extração
  difere da bild-tabela genérica e está documentada aqui.
---

# orbit-tabela `v1`

## Objetivo

Gerar o array JSON consolidado do empreendimento ORBIT seguindo o mesmo formato de saída da skill `bild-tabela v4` (campos `descricao`, `status`, `valor`), mas usando uma lógica de extração específica para o formato da tabela da ORBIT.

```json
[
  { "descricao": "918",  "status": "Disponível", "valor": 364830.82 },
  { "descricao": "1810", "status": "Vendido",    "valor": 400002.61 }
]
```

Esta skill é uma especialização. Ela existe porque a tabela da ORBIT **não se encaixa** nos formatos A (por unidade) nem B (por andar com coluna FINAIS) descritos na bild-tabela. Aplicar a lógica genérica leva a erro sistemático de associação de valores.

---

## Por que a ORBIT é um caso especial

A bild-tabela genérica presume um de dois formatos:

- **Formato A**: cada linha já é uma unidade (`descricao` na coluna identificadora).
- **Formato B**: cada linha é um andar com uma coluna `FINAIS` que diz quais unidades existem naquele andar.

A ORBIT é um **Formato C**: matriz `(PAV × área) → TOTAL`. Cada linha da tabela é uma tupla `(PAV, m², TOTAL)` que representa o preço de uma **ÁREA** específica naquele pavimento, não uma unidade nem um conjunto explícito de finais.

Consequências:

1. A lista de apartamentos **não existe na tabela**. Ela existe **apenas no espelho**.
2. Múltiplos apartamentos do mesmo PAV compartilham a mesma linha da tabela quando têm a mesma área.
3. A chave de busca do valor é o par `(PAV, m²)` — não a posição da linha nem o final do apartamento.

---

## Tipos obrigatórios

Idênticos à bild-tabela v4:

| Campo | Tipo | Observação |
|-------|------|-----------|
| `descricao` | string | Número do apartamento como aparece no espelho (ex: `"918"`, `"1810"`) |
| `status` | string | Apenas: `"Disponível"`, `"Reservado"`, `"Vendido"` ou `"REVISAR_MANUALMENTE"` |
| `valor` | float | Valor numérico sem formatação (ex: `364830.82`); `0.0` se indisponível |

### Conversão de valor para float

```python
import re

def parse_valor(raw: str) -> float:
    """Converte 'R$ 364.830,82' para 364830.82"""
    if not raw:
        return 0.0
    digits = re.sub(r'[^\d,]', '', str(raw))
    digits = digits.replace(',', '.')
    try:
        return float(digits)
    except ValueError:
        return 0.0
```

---

## Estrutura da tabela de preços da ORBIT

Cabeçalho: `Pav | m² | Entrada | MENSAIS | INTERMEDIARIAS | FINANCIAMENTO | TOTAL`. A coluna usada é **TOTAL**.

Cada PAV (1° ao 18°) aparece como bloco com várias linhas, uma por área única:

- **PAVs 1° a 9°**: até 6 áreas — 27,55 / 30,22 / 32,10 / 36,80 / 45,76 / 48,32 m²
- **PAV 10°**: apenas 3 áreas — 27,55 / 30,22 / 32,10 m² (pavimento parcial)
- **PAVs 11° e 12°**: 6 áreas (idem 1°–9°)
- **PAVs 13° a 18°**: 5 áreas — 27,55 / 32,10 / 36,80 / 45,76 / 48,32 m² (sem 30,22)

Há também a linha **"Terreo"** com 127,05 m², que corresponde à **Loja 1** do espelho. Essa unidade deve ser **IGNORADA** na saída.

⚠️ Cada PAV tem só 3 a 6 linhas na tabela, mas o pavimento correspondente no espelho tem 7, 12, 16 ou 18 apartamentos. **NUNCA** associe a 1ª linha do PAV ao final 01, a 2ª ao final 02, etc. — isso é o erro mais comum e está errado. A chave de busca é sempre `(PAV, área)`.

---

## Estrutura do espelho

O espelho é visual. A legenda traz onze categorias, mas na ORBIT apenas três aparecem nos quadrados:

| Cor do quadrado | Status bruto (legenda) | `status` no JSON |
|----------------|------------------------|------------------|
| Verde | Livre | `"Disponível"` |
| Roxo / lavanda | Permutante | `"Vendido"` |
| Preto | Vendida | `"Vendido"` |

Justificativa do mapeamento Permutante → Vendido: unidades em permuta estão comprometidas (não disponíveis para venda nem reserva). Esse é o mapeamento adotado no projeto ORBIT.

Categorias da bild-tabela genérica que **não aparecem** nos quadrados da ORBIT (Bloqueada, Interesse, Reservada, Em aprovação, Pré-venda, Comercial, Jurídico, Crédito/Repasse) não precisam de tratamento. Se aparecerem em alguma versão futura do espelho, seguir o mapeamento da bild-tabela.

Cada quadrado contém o número do apartamento e a área (ex: `"Apto 918 / 30m²"`). A área no espelho é **sempre um inteiro** e corresponde ao m² da tabela arredondado para baixo.

---

## Layout do pavimento no espelho

Cada PAV tem um conjunto fixo de finais. Use esta referência como apoio à conferência (a leitura visual do espelho prevalece):

```text
PAVs 13°–18° (16 finais, sem 17/18):
  01–06 = 27 m²  |  07 = 36 m²  |  08 = 45 m²  |  09 = 48 m²  |  10 = 32 m²  |  11–16 = 27 m²

PAVs 1°–9° (18 finais):
  01–08 = 27 m²  |  09 = 36 m²  |  10 = 45 m²  |  11 = 48 m²  |  12 = 32 m²  |  13–16 = 27 m²  |  17–18 = 30 m²

PAVs 11° e 12° (12 finais):
  01–02 = 27 m²  |  03 = 36 m²  |  04 = 45 m²  |  05 = 48 m²  |  06 = 32 m²  |  07–10 = 27 m²  |  11–12 = 30 m²

PAV 10° (7 finais — pavimento parcial):
  02 = 32 m²  |  03–06 = 27 m²  |  07–08 = 30 m²
```

---

## Mapeamento de área (espelho → tabela)

A área do espelho é a versão da tabela arredondada para baixo. Use-a como chave de busca:

```text
27 → 27,55
30 → 30,22
32 → 32,10
36 → 36,80
45 → 45,76
48 → 48,32
```

Se aparecer alguma área inteira fora dessa lista, marcar a unidade como `"REVISAR_MANUALMENTE"`.

---

## Pipeline de Extração

### Etapa 1 — Renderizar o espelho como imagem

O espelho é fonte visual. Extração textual simples NÃO é suficiente. Renderizar cada página do espelho em pelo menos 200 dpi antes de qualquer análise.

### Etapa 2 — Listar todas as unidades do espelho

Percorrer as páginas do espelho na ordem em que os PAVs aparecem (na ORBIT, a ordem física é decrescente: PAV 18° na primeira página, descendo até PAV 1° e Loja 1).

Para cada quadrado:
- registrar número do apartamento (texto `"Apto NNN"` ou `"Apto NNNN"`);
- registrar o inteiro imediatamente antes de `"m²"` na célula (área do espelho);
- registrar a cor de fundo do quadrado.

**Esta lista é a fonte de verdade para `descricao`.** Não inferir unidades a partir da tabela de preços.

Ignorar a unidade `"Loja 1"` (127 m²). Incluir TODAS as outras, incluindo as do PAV 1° (aptos 101–118).

### Etapa 3 — Derivar o PAV

Para cada apartamento listado:

- se número < 1000 → PAV é o primeiro dígito (`901` → PAV 9; `401` → PAV 4);
- se número ≥ 1000 → PAV são os dois primeiros dígitos (`1203` → PAV 12; `1810` → PAV 18).

### Etapa 4 — Mapear a área para a tabela

Aplicar `27→27,55`, `30→30,22`, `32→32,10`, `36→36,80`, `45→45,76`, `48→48,32`.

### Etapa 5 — Buscar o TOTAL na tabela pelo par (PAV, m²)

Localizar na tabela a linha que tem AQUELE PAV e AQUELE m². Usar o valor da coluna **TOTAL**.

⚠️ Múltiplos apartamentos do mesmo PAV com a mesma área recebem o **MESMO valor** — isso é esperado e correto. Exemplo: no PAV 9, os aptos 901, 902, 903, 904, 905, 906, 907, 908, 913, 914, 915 e 916 são todos 27 m² no espelho (27,55 na tabela), então todos têm `valor = 334883.82`.

⚠️ **Nunca usar** colunas de parcelas como valor (Entrada, MENSAIS, INTERMEDIARIAS, FINANCIAMENTO). A coluna correta é sempre a rotulada **TOTAL**.

### Etapa 6 — Determinar o status pela cor

```text
Verde (Livre)        → "Disponível"
Preto (Vendida)      → "Vendido"
Roxo (Permutante)    → "Vendido"
Cor ambígua / outra  → "REVISAR_MANUALMENTE"
```

Não usar número do apartamento, final, andar, preço ou qualquer outro sinal para inferir status. Apenas a cor.

### Etapa 7 — Montar o array JSON

```python
result = []
for unidade in unidades_do_espelho:
    if unidade['descricao'] == 'Loja 1':
        continue  # ignorar térreo

    pav = int(unidade['descricao'][:1] if int(unidade['descricao']) < 1000 else unidade['descricao'][:2])
    m2_tabela = mapear_area(unidade['m2_espelho'])
    valor = buscar_total(pav, m2_tabela)
    status = mapear_status_cor(unidade['cor'])

    result.append({
        "descricao": unidade['descricao'],
        "status": status,
        "valor": valor
    })

# Ordenar por número crescente (numérico, não alfabético)
result.sort(key=lambda x: int(x['descricao']))

import json
print(json.dumps(result, ensure_ascii=False, indent=2))
```

---

## Validações Obrigatórias

Antes de retornar o array, verificar:

1. Toda unidade do array existe no espelho e foi listada na Etapa 2.
2. Nenhuma unidade foi inferida a partir da tabela de preços.
3. Loja 1 / Terreo excluídos da saída.
4. `valor` veio da coluna TOTAL, nunca de Entrada / MENSAIS / INTERMEDIARIAS / FINANCIAMENTO.
5. Menor `valor` do array > R$ 100.000 (se for menor, coluna errada foi usada).
6. `status` veio exclusivamente da cor do quadrado.
7. Saída ordenada por `descricao` numericamente crescente.

### Validação anti-erro específica da ORBIT

Três checagens que pegam exatamente os erros já observados em execuções anteriores:

**1. Sequência crescente proibida.** Dentro de um mesmo PAV, se os valores estiverem em ordem crescente conforme o final do apartamento aumenta (ex: 101 com o menor valor, 102 com o próximo, 103 com o próximo, e assim por diante), **PARE**. Isso é o sintoma do erro de associação por ordem em vez de por área. Refaça a busca usando o par (PAV, m²).

**2. Repetição esperada.** Dentro de um mesmo PAV, valores iguais devem aparecer para todos os apartamentos com a mesma área. Se cada apartamento de um PAV tem valor único e distinto, a busca está errada.

**3. Aptos coerentes com o layout.** O número total de unidades por PAV deve bater com:
   - PAVs 13°–18°: 16 unidades cada
   - PAVs 1°–9°: 18 unidades cada
   - PAVs 11° e 12°: 12 unidades cada
   - PAV 10°: 7 unidades

   Se você gerou aptos como `1213`–`1218` (não existem, PAV 12 só vai até final 12), você se confundiu com a tabela genérica.

---

## Log de Execução (exibir no chat após o array)

```
✅ <N> unidades processadas
Disponível: <X> | Vendido: <Y> | REVISAR_MANUALMENTE: <Z>

⚠️ Inconsistências:
- <listar somente o que for relevante>
```

Referência: para o espelho de Maio/2026 da ORBIT, a saída esperada tem **289 unidades** (todos os apartamentos do espelho menos Loja 1), distribuídas aproximadamente em 152 `Disponível` e 137 `Vendido` (115 Vendida + 22 Permutante somados).

---

## Restrições

- Não inferir status pela tabela de vendas.
- Não inferir status por preço, metragem, andar, final ou posição.
- Não associar valores em ordem ao final do apartamento. A chave é `(PAV, m²)`.
- Não inventar apartamentos a partir da tabela de preços. A lista vem do espelho.
- Não usar colunas de parcelas como valor — usar exclusivamente a coluna TOTAL.
- Não incluir Loja 1 / Terreo no array.
- Não resolver duplicidades automaticamente; marcar `"REVISAR_MANUALMENTE"`.
- Não exibir status bruto (Livre / Permutante / Vendida) no array — apenas o padronizado.

---

## Erros comuns a evitar

Três padrões de erro já observados em execuções anteriores. Se reconhecer qualquer um, refazer do zero.

**1. Associar valores em ordem ao final do apartamento.** Sintoma: no PAV 1, o apto 101 recebe a 1ª linha da tabela, 102 recebe a 2ª, 103 a 3ª, etc. Causa: tratar a tabela como lista sequencial em vez de matriz. Correção: a chave é o par `(PAV, m²)`, não a posição do final.

**2. Inventar apartamentos a partir da tabela.** Sintoma: gerar aptos como `1001`, `1013`–`1018`, `1213`–`1218` quando esses pavimentos têm menos finais. Causa: aplicar a Etapa 4 da bild-tabela genérica e supor 16 ou 18 finais para todo PAV. Correção: o número de unidades por PAV vem do espelho, não da tabela.

**3. Atribuir status por padrão posicional.** Sintoma: todos os aptos do 101 ao 818 ficam `"Vendido"` e todos do 901 em diante ficam `"Disponível"`. Causa: não ler a cor do quadrado, inferir por bloco do PDF. Correção: cada quadrado tem que ser inspecionado visualmente, individualmente.

---

## Exemplo mínimo de saída correta

```json
[
  { "descricao": "917",  "status": "Disponível", "valor": 364830.82 },
  { "descricao": "918",  "status": "Disponível", "valor": 364830.82 },
  { "descricao": "1810", "status": "Vendido",    "valor": 400002.61 }
]
```

Justificativa:

- **918**: Verde no espelho, 30 m² → PAV 9, mapeamento 30→30,22, linha (PAV 9, m² 30,22) da tabela = R$ 364.830,82.
- **917**: também Verde e também 30 m² no PAV 9 → MESMO valor (a chave é a área, não o final).
- **1810**: Preto no espelho, 32 m² → PAV 18, mapeamento 32→32,10, linha (PAV 18, m² 32,10) da tabela = R$ 400.002,61.
