# Manual — Rodar a tabela RIVA (XLSX consolidado)

A Riva manda **um único XLSX com 13 empreendimentos** (`TabelaRIVA/TABELA RIVA MAIO_2026.xlsx`).
Cada chamada extrai **só o empreendimento pedido** via a flag `--empreendimento`, simulando o
`nome_empreendimento` que viria do banco da Blow.

> **Como funciona:** o runner converte o XLSX para **TSV** (SheetJS) e envia como bloco de texto
> (a Messages API não lê `.xlsx` base64 como documento). A skill `riva-tabela` faz o **match
> semântico** do nome (ex.: `ÁPICE` → `Ápice Home Riva`), o **filtro por torre** (`- T2` → só
> `BL02`), descarta vagas/lojas e emite via `emit_unidades`. Nenhum filtro é feito em TS.

## Pré-requisitos (uma vez)

```powershell
npm install
Copy-Item .env.example .env   # preencha ANTHROPIC_API_KEY
```

## Comandos prontos — por caso (cobrem os 9 critérios de aceite)

> O atalho `--construtora riva` já aponta para a skill e o XLSX. O `--expected` é opcional e
> aponta para o ground truth em `fixtures/riva/` (gerado de forma determinística do XLSX).

```powershell
# 1) Ápice — 68 unidades, bloco 1
npm run extract -- --construtora riva --empreendimento "Ápice Home Riva" --expected fixtures/riva/riva-apice-home-riva.json

# 2) Matching semântico: "ÁPICE" deve dar as MESMAS 68 unidades
npm run extract -- --construtora riva --empreendimento "ÁPICE" --expected fixtures/riva/riva-apice-home-riva.json

# 3) Filtro por torre: Reserva dos Buritis - T2 → 1 unidade (0304, bloco 2, 473355)
npm run extract -- --construtora riva --empreendimento "Reserva dos Buritis - T2" --expected fixtures/riva/riva-reserva-dos-buritis-t2.json

# 4) Torre inexistente: Reserva dos Buritis - T3 → [] + inconsistência "torre_nao_encontrada_no_xlsx"
npm run extract -- --construtora riva --empreendimento "Reserva dos Buritis - T3" --expected fixtures/riva/riva-reserva-dos-buritis-t3.json

# 5) Só lojas: Be You Barro Preto Residence → [] + "empreendimento_sem_unidades_elegiveis"
npm run extract -- --construtora riva --empreendimento "Be You Barro Preto Residence" --expected fixtures/riva/riva-be-you-barro-preto.json

# 6) Nome inexistente: Lorem Ipsum → [] + "nome_empreendimento_nao_encontrado"
npm run extract -- --construtora riva --empreendimento "Lorem Ipsum" --expected fixtures/riva/riva-inexistente.json

# 7) Regressão completa: Essenza (71 unidades, blocos 1-4) deve dar identico:true
npm run extract -- --construtora riva --empreendimento "Essenza Home Riva" --expected fixtures/riva/riva-essenza-home-riva.json
```

Sem `--expected`, o runner só imprime o JSON canônico (validação manual):

```powershell
npm run extract -- --construtora riva --empreendimento "Sun Raja"
```

## Empreendimento → fixture de regressão

| `--empreendimento` (entrada) | Esperado | Fixture |
|---|---|---|
| `Essenza Home Riva` | 71, blocos 1-4 | `fixtures/riva/riva-essenza-home-riva.json` |
| `Ápice Home Riva` / `ÁPICE` | 68, bloco 1 | `fixtures/riva/riva-apice-home-riva.json` |
| `Sun Raja` / `Sun Raja Residence` | 22, bloco 1 | `fixtures/riva/riva-sun-raja-residence.json` |
| `Be All Jaraguá Residence` | 17, bloco 1 | `fixtures/riva/riva-be-all-jaragua-residence.json` |
| `Eleva Residence Riva` | 15, blocos 2-3 | `fixtures/riva/riva-eleva-residence-riva.json` |
| `Vivence Lagoa Riva` | 15, bloco 1 | `fixtures/riva/riva-vivence-lagoa-riva.json` |
| `Neo Pampulha Residence` | 5, blocos 1-2 | `fixtures/riva/riva-neo-pampulha-residence.json` |
| `Sky Raja Residence` | 3, bloco 1 | `fixtures/riva/riva-sky-raja-residence.json` |
| `Reserva dos Buritis` | 2, blocos 2 e 4 | `fixtures/riva/riva-reserva-dos-buritis.json` |
| `Reserva dos Buritis - T2` | 1, bloco 2 | `fixtures/riva/riva-reserva-dos-buritis-t2.json` |
| `Reserva dos Buritis - T4` | 1, bloco 4 | `fixtures/riva/riva-reserva-dos-buritis-t4.json` |
| `Reserva dos Buritis - T3` | `[]` | `fixtures/riva/riva-reserva-dos-buritis-t3.json` |
| `Be Up Silva Lobo Residence` | 1, bloco 1 | `fixtures/riva/riva-be-up-silva-lobo.json` |
| `Be Easy Studios Riva` | `[]` (só vagas) | `fixtures/riva/riva-be-easy-studios-riva.json` |
| `Be You Barro Preto Residence` | `[]` (só lojas) | `fixtures/riva/riva-be-you-barro-preto.json` |
| `Go Up Residence` | `[]` (só loja) | `fixtures/riva/riva-go-up-residence.json` |

(Há também `riva-neo-pampulha-residence-t1..t4.json` para testar filtro por torre.)

## Teste de injeção de falha (critério 8)

Na skill `skills/riva-tabela.md`, troque a instrução de `valor` para usar a coluna
`Valor de Avaliação Bancária`. Rode o caso 1 (Ápice) com `--expected` → a comparação deve
**falhar** (todos os valores ficam menores, em `valor difere`). **Reverta depois.**

## Regenerar os fixtures (se o XLSX mudar)

```powershell
npx tsx scripts/gen-riva-fixtures.ts
```
O script imprime o resumo por empreendimento (aptos/blocos) e reescreve `fixtures/riva/*.json`.

## Como ler o resultado

- **`RESULTADO (JSON canônico)`** — `[{descricao, bloco, status, valor}]`, só Disponível.
- **Resumo / `Inconsistências`** — o que o modelo reportou (ex.: torre não encontrada).
- **`COMPARAÇÃO`** — diff por `(bloco, descricao)`, valor **exato**. `✅ idêntico` = bateu com o
  ground truth.

## Adicionar mês novo / outro empreendimento

1. Atualize o XLSX em `TabelaRIVA/` (ou ajuste o caminho em `src/construtoras.ts`).
2. `npx tsx scripts/gen-riva-fixtures.ts` para regenerar o ground truth.
3. Rode `--construtora riva --empreendimento "<nome do banco>"`.
