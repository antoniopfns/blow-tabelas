"""Função genérica de leitora — usada para Leitora 1 e Leitora 2."""
import anthropic

import config
from helpers import extrair_json


def rodar_leitora(
    client: anthropic.Anthropic,
    pdf_base64: str,
    pdf_filename: str,
    prompt_sistema: str,
    temperature: float,
    rotulo: str,
) -> dict:
    """Roda uma IA leitora contra um PDF e retorna o JSON parseado.

    Retorno: {
        "rotulo": str,
        "modelo": str,
        "temperature": float,
        "resposta_json": dict,    # o {"sucesso": ..., "data": [...]}
        "resposta_raw": str,
        "usage": {"input_tokens": int, "output_tokens": int},
    }
    """
    print(f"\n→ Rodando {rotulo} ({config.MODEL_LEITORA}, temp={temperature})...")

    pdf_block = {
        "type": "document",
        "source": {
            "type": "base64",
            "media_type": "application/pdf",
            "data": pdf_base64,
        },
        "title": pdf_filename,
        "citations": {"enabled": True},
    }
    if config.USAR_CACHE_PDF:
        pdf_block["cache_control"] = {"type": "ephemeral"}

    response = client.messages.create(
        model=config.MODEL_LEITORA,
        max_tokens=config.LEITORA_MAX_TOKENS,
        temperature=temperature,
        system=prompt_sistema,
        messages=[
            {
                "role": "user",
                "content": [
                    pdf_block,
                    {
                        "type": "text",
                        "text": (
                            "Analise o PDF acima e retorne o JSON conforme "
                            "as regras do system prompt."
                        ),
                    },
                ],
            }
        ],
    )

    texto_resposta = "".join(
        block.text for block in response.content if block.type == "text"
    )

    try:
        resposta_json = extrair_json(texto_resposta)
    except ValueError:
        print(
            f"⚠️  {rotulo}: falha ao parsear JSON. Texto bruto:\n{texto_resposta}"
        )
        raise

    return {
        "rotulo": rotulo,
        "modelo": response.model,
        "temperature": temperature,
        "resposta_json": resposta_json,
        "resposta_raw": texto_resposta,
        "usage": {
            "input_tokens": response.usage.input_tokens,
            "output_tokens": response.usage.output_tokens,
        },
    }
