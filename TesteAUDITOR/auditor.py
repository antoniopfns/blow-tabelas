"""Função do auditor — só roda quando o comparador detecta divergência."""
import json

import anthropic

import config
from helpers import extrair_json


def rodar_auditor(
    client: anthropic.Anthropic,
    pdf_base64: str,
    pdf_filename: str,
    saida_ia_1: dict,
    saida_ia_2: dict,
    prompt_auditor: str,
    prompt_ia_1: str,
    prompt_ia_2: str,
) -> dict:
    """Roda o auditor sobre uma divergência. Retorna o JSON do veredito.

    O auditor lê o PDF de forma independente antes de comparar (Fase 1 do
    prompt, princípio anti-viés). Por isso recebe o PDF inteiro de novo.
    """
    print(
        f"\n→ Rodando AUDITOR ({config.MODEL_AUDITORA} + extended thinking)..."
    )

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

    # Monta o payload textual com todos os artefatos da divergência
    contexto = f"""<auditoria>
<resposta_ia_1>
{json.dumps(saida_ia_1["resposta_json"], ensure_ascii=False, indent=2)}
</resposta_ia_1>

<resposta_ia_2>
{json.dumps(saida_ia_2["resposta_json"], ensure_ascii=False, indent=2)}
</resposta_ia_2>

<prompt_base1>
{prompt_ia_1}
</prompt_base1>

<prompt_base2>
{prompt_ia_2}
</prompt_base2>
</auditoria>

Audite conforme o system prompt: leia o PDF acima de forma independente \
primeiro (construa seu gabarito interno), só depois compare contra as \
respostas das IAs. Retorne exclusivamente o JSON do veredito."""

    response = client.messages.create(
        model=config.MODEL_AUDITORA,
        max_tokens=config.AUDITORA_MAX_TOKENS,
        temperature=1.0,  # exigido pela API quando thinking está habilitado
        thinking={
            "type": "enabled",
            "budget_tokens": config.AUDITORA_THINKING_BUDGET,
        },
        system=prompt_auditor,
        messages=[
            {
                "role": "user",
                "content": [
                    pdf_block,
                    {"type": "text", "text": contexto},
                ],
            }
        ],
    )

    texto_resposta = "".join(
        block.text for block in response.content if block.type == "text"
    )
    thinking_text = "".join(
        block.thinking
        for block in response.content
        if block.type == "thinking"
    )

    try:
        veredito = extrair_json(texto_resposta)
    except ValueError:
        print(
            f"⚠️  Auditor: falha ao parsear JSON. Texto bruto:\n{texto_resposta}"
        )
        raise

    return {
        "modelo": response.model,
        "veredito_json": veredito,
        "resposta_raw": texto_resposta,
        "thinking_raw": thinking_text,
        "usage": {
            "input_tokens": response.usage.input_tokens,
            "output_tokens": response.usage.output_tokens,
        },
    }
