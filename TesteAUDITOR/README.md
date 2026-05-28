<<<<<<< HEAD
# Pipeline Blow — Sandbox de Teste

Sandbox Python para validar o circuito de leitura automatizada de tabelas de vendas com Claude. Roda local, sem backend, sem banco, sem fila.

## Fluxo

```
PDF → Leitora 1 (Sonnet 4.6)        → JSON₁
PDF → Leitora 2 (Sonnet 4.6, temp=0.1) → JSON₂
        ↓
   Comparador determinístico (Python)
        ↓
   se divergiram → Auditor (Opus 4.7 + extended thinking) → veredito
```

## Estrutura

```
blow_pipeline_teste/
├── main.py              # Orquestrador (CLI)
├── config.py            # Modelos, temperatures, tolerâncias
├── helpers.py           # I/O e parser tolerante de JSON
├── leitora.py           # Função genérica usada por Leitora 1 e 2
├── comparador.py        # Comparação determinística entre JSONs
├── auditor.py           # Função do auditor (Opus + thinking)
├── prompts/
│   ├── prompt_base1_pdf.md
│   ├── prompt_base2_pdf.md
│   └── prompt_base3_auditor.md
├── pdfs_teste/          # Coloque seus PDFs aqui
├── requirements.txt
├── .env.example
└── .gitignore
```

## Instalação

```bash
# 1. (Opcional) Criar virtualenv
python -m venv .venv
source .venv/bin/activate          # Linux/macOS
# .venv\Scripts\activate           # Windows

# 2. Instalar dependências
pip install -r requirements.txt

# 3. Configurar API key
cp .env.example .env
# Edite .env e cole sua ANTHROPIC_API_KEY
```

## Uso

### Rodar com o PDF padrão (`pdfs_teste/tabela_exemplo.pdf`)

```bash
python main.py
```

### Rodar com um PDF específico

```bash
python main.py pdfs_teste/empreendimento_X.pdf
python main.py /caminho/absoluto/arquivo.pdf
```

### Ver o raciocínio interno do auditor

```bash
python main.py meu_pdf.pdf --show-thinking
```

## O que cada coisa faz

### `main.py`
Orquestra tudo: carrega arquivos → roda Leitora 1 → roda Leitora 2 → compara → roda Auditor se divergiram. Toda a saída via `print`.

### `config.py`
Constantes centralizadas. **É aqui que você ajusta**:
- `MODEL_LEITORA` / `MODEL_AUDITORA` — IDs dos modelos Claude
- `LEITORA_1_TEMP` / `LEITORA_2_TEMP` — temperatures
- `TOLERANCIA_VALOR` / `TOLERANCIA_AREA` — abaixo desse valor não dispara auditor (zere para forçar qualquer divergência byte-a-byte)
- `USAR_CACHE_PDF` — prompt caching do PDF (economiza em sessões de iteração)

### `leitora.py`
Função única `rodar_leitora()`, parametrizada por prompt e temperature. Mesma função serve para Leitora 1 e Leitora 2.

### `comparador.py`
Lógica determinística. Chave de match entre unidades: `(bloco, descricao)`. Compara campo a campo aplicando as tolerâncias. Retorna `ResultadoComparacao` com lista de `Divergencia`. Configurado para acionar auditor em **qualquer divergência**.

### `auditor.py`
Função `rodar_auditor()` que recebe PDF + ambos JSONs + ambos prompts. Usa Opus 4.7 com `thinking` habilitado — lê o PDF de forma independente antes de comparar (anti-viés, Fase 1 do prompt do auditor).

### `prompts/`
Os três prompts em Markdown. **Edite estes arquivos** para iterar. Não precisa reiniciar nada — `main.py` recarrega a cada execução.

## Iteração típica

1. Coloca um PDF em `pdfs_teste/`.
2. Roda `python main.py pdfs_teste/seu.pdf`.
3. Olha o output: as duas leitoras concordaram? Se sim, vai pra próximo PDF. Se não, lê o veredito do auditor.
4. Se o auditor sugerir alteração de prompt, edita o `.md` correspondente em `prompts/`.
5. Roda de novo no mesmo PDF.

## Notas técnicas

- **Temperature do auditor é 1.0**: exigência da API quando `thinking` está habilitado. Não compromete consistência, pois o prompt amarra a saída em schema rígido.
- **Prompt caching ativo**: a segunda chamada (Leitora 2) e o Auditor reaproveitam o PDF cacheado por até 5 min. Reduz custo em sessões longas de iteração no mesmo PDF.
- **Quando ambas as IAs retornam `sucesso: false`**: o comparador considera "concordância em falhar" e NÃO aciona o auditor. Se quiser o oposto (auditor para confirmar ilegibilidade), edite `comparador.py`.
- **Parser tolerante de JSON**: os prompts pedem JSON puro, mas se o modelo adicionar ``` ```json ... ``` `` ` ou texto extra, o `extrair_json()` consegue extrair mesmo assim.

## Modelos usados

| Papel       | Modelo               | Temperature | Notas                          |
|-------------|----------------------|-------------|--------------------------------|
| Leitora 1   | claude-sonnet-4-6    | 0.0         | extratora tabela-first         |
| Leitora 2   | claude-sonnet-4-6    | 0.1         | quebra determinismo            |
| Auditor     | claude-opus-4-7      | 1.0         | extended thinking habilitado   |

Se os IDs mudarem (ex.: a Anthropic publicar uma versão com sufixo de data), basta atualizar em `config.py`.
=======
# blow-pipeline-teste
Pipeline de Tabelas da Blow com IA. 
>>>>>>> 6edd2c9c36d54f3047bcf690a01320101f335e53
