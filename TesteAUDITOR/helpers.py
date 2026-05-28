"""Helpers de I/O e parsing."""
import base64
import json
import re
from pathlib import Path


def carregar_pdf_base64(path: Path) -> str:
    """Lê um PDF do disco e retorna como string base64."""
    if not path.exists():
        raise FileNotFoundError(f"PDF não encontrado: {path}")
    return base64.standard_b64encode(path.read_bytes()).decode("utf-8")


def carregar_prompt(path: Path) -> str:
    """Lê um arquivo de prompt do disco."""
    if not path.exists():
        raise FileNotFoundError(f"Prompt não encontrado: {path}")
    return path.read_text(encoding="utf-8")


def extrair_json(texto: str) -> dict:
    """Parser tolerante: extrai JSON mesmo que o modelo adicione markdown ou
    texto extra.

    Estratégia:
    1. Tenta json.loads direto.
    2. Procura por bloco ```json ... ```.
    3. Procura pelo primeiro { ... } balanceado.
    """
    # 1. Tentativa direta
    try:
        return json.loads(texto)
    except json.JSONDecodeError:
        pass

    # 2. Bloco ```json ... ```
    match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", texto, re.DOTALL)
    if match:
        try:
            return json.loads(match.group(1))
        except json.JSONDecodeError:
            pass

    # 3. Primeiro objeto { ... } balanceado
    inicio = texto.find("{")
    if inicio != -1:
        nivel = 0
        for i in range(inicio, len(texto)):
            if texto[i] == "{":
                nivel += 1
            elif texto[i] == "}":
                nivel -= 1
                if nivel == 0:
                    try:
                        return json.loads(texto[inicio:i + 1])
                    except json.JSONDecodeError:
                        break

    raise ValueError(
        f"Não foi possível extrair JSON da resposta:\n{texto[:500]}..."
    )
