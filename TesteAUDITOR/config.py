"""Configurações centralizadas do pipeline de teste."""
from pathlib import Path

# ───────── ARQUIVOS ─────────
BASE_DIR = Path(__file__).parent.resolve()
PROMPTS_DIR = BASE_DIR / "prompts"
PDFS_DIR = BASE_DIR / "pdfs_teste"

PROMPT_LEITORA_1_PATH = PROMPTS_DIR / "prompt_base1_pdf.md"
PROMPT_LEITORA_2_PATH = PROMPTS_DIR / "prompt_base2_pdf.md"
PROMPT_AUDITOR_PATH = PROMPTS_DIR / "prompt_base3_auditor.md"

# PDF padrão (pode ser sobrescrito via CLI)
PDF_PATH_DEFAULT = PDFS_DIR / "tabela_exemplo.pdf"

# ───────── MODELOS ─────────
MODEL_LEITORA = "claude-sonnet-4-6"
MODEL_AUDITORA = "claude-opus-4-7"

# ───────── PARÂMETROS ─────────
LEITORA_1_TEMP = 0.0
LEITORA_2_TEMP = 0.1  # mínimo de estocasticidade para quebrar determinismo

LEITORA_MAX_TOKENS = 16000
AUDITORA_MAX_TOKENS = 8000
AUDITORA_THINKING_BUDGET = 5000

# ───────── COMPARADOR ─────────
# Tolerâncias do comparador determinístico. Diferenças MENORES que estes
# valores NÃO acionam o auditor (são tratadas como ruído de arredondamento,
# alinhado com a taxonomia "erro leve" do prompt do auditor).
# Zere para forçar "qualquer divergência byte-a-byte" aciona auditor.
TOLERANCIA_VALOR = 1.0  # R$
TOLERANCIA_AREA = 0.01  # m²

# Habilita prompt caching do PDF (runs sucessivos no mesmo PDF ficam ~10% do
# custo do bloco do PDF por até 5 minutos).
USAR_CACHE_PDF = True
