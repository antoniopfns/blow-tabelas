# Pasta de entrada — PDFs da ORBIT

Coloque aqui os dois PDFs antes de rodar o teste:

| Arquivo | Conteúdo |
|---------|----------|
| `tabela.pdf` | Tabela de preços da ORBIT (matriz PAV × m² × TOTAL) |
| `espelho.pdf` | Espelho visual da ORBIT (quadrados coloridos por status) |

## Como obter os arquivos

Os PDFs devem ser os documentos oficiais da ORBIT fornecidos pela BILD.
Renomeie-os exatamente como `tabela.pdf` e `espelho.pdf` antes de rodar.

## Exemplo de uso após colocar os arquivos aqui

```bash
npm run orbit -- --mode both \
  --skill ./skills/orbit-tabela.md \
  --tabela ./input/tabela.pdf \
  --espelho ./input/espelho.pdf
```

## Referência esperada (espelho Maio/2026)

- Total de unidades: ~289 (excluindo Loja 1)
- Disponível: ~152
- Vendido: ~137 (Vendida + Permutante)
- Menor valor positivo: acima de R$ 100.000
