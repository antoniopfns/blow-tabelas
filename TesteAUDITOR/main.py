"""Orquestrador do pipeline de teste.

Uso:
    python main.py                                # usa o PDF padrão de config.py
    python main.py caminho/para/outro.pdf         # usa o PDF informado
    python main.py --show-thinking caminho.pdf    # mostra o thinking do auditor
"""
import argparse
import json
import os
import sys
from pathlib import Path

import anthropic
from dotenv import load_dotenv

import config
from auditor import rodar_auditor
from comparador import comparar_resultados, imprimir_comparacao
from helpers import carregar_pdf_base64, carregar_prompt
from leitora import rodar_leitora


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Pipeline Blow — sandbox de teste"
    )
    parser.add_argument(
        "pdf",
        nargs="?",
        default=str(config.PDF_PATH_DEFAULT),
        help=f"Caminho para o PDF (padrão: {config.PDF_PATH_DEFAULT})",
    )
    parser.add_argument(
        "--show-thinking",
        action="store_true",
        help="Imprime o raciocínio interno do auditor (verboso)",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    # ─── Carrega variáveis de ambiente ───
    load_dotenv()
    if not os.environ.get("ANTHROPIC_API_KEY"):
        print(
            "❌ ANTHROPIC_API_KEY não definida. "
            "Crie um arquivo .env (copie de .env.example) ou exporte a variável."
        )
        return 1

    client = anthropic.Anthropic()
    print(f"SDK Anthropic versão: {anthropic.__version__}")

    # ─── Carrega arquivos ───
    pdf_path = Path(args.pdf).expanduser().resolve()
    print(f"\n📄 PDF: {pdf_path}")
    pdf_b64 = carregar_pdf_base64(pdf_path)
    print(f"   Tamanho: {len(pdf_b64) // 1024} KB (base64)")

    prompt_1 = carregar_prompt(config.PROMPT_LEITORA_1_PATH)
    prompt_2 = carregar_prompt(config.PROMPT_LEITORA_2_PATH)
    prompt_aud = carregar_prompt(config.PROMPT_AUDITOR_PATH)
    print(
        f"📜 Prompts: leitora1={len(prompt_1)} chars, "
        f"leitora2={len(prompt_2)} chars, "
        f"auditor={len(prompt_aud)} chars"
    )

    # ─── Leitora 1 ───
    saida_1 = rodar_leitora(
        client=client,
        pdf_base64=pdf_b64,
        pdf_filename=pdf_path.name,
        prompt_sistema=prompt_1,
        temperature=config.LEITORA_1_TEMP,
        rotulo="LEITORA 1",
    )
    print(
        f"   Tokens: in={saida_1['usage']['input_tokens']}, "
        f"out={saida_1['usage']['output_tokens']}"
    )
    print("\n📋 SAÍDA LEITORA 1:")
    print(json.dumps(saida_1["resposta_json"], ensure_ascii=False, indent=2))

    # ─── Leitora 2 ───
    saida_2 = rodar_leitora(
        client=client,
        pdf_base64=pdf_b64,
        pdf_filename=pdf_path.name,
        prompt_sistema=prompt_2,
        temperature=config.LEITORA_2_TEMP,
        rotulo="LEITORA 2",
    )
    print(
        f"   Tokens: in={saida_2['usage']['input_tokens']}, "
        f"out={saida_2['usage']['output_tokens']}"
    )
    print("\n📋 SAÍDA LEITORA 2:")
    print(json.dumps(saida_2["resposta_json"], ensure_ascii=False, indent=2))

    # ─── Comparador ───
    comparacao = comparar_resultados(saida_1, saida_2)
    imprimir_comparacao(comparacao)

    # ─── Auditor (só se divergiram) ───
    if comparacao.divergiram:
        saida_aud = rodar_auditor(
            client=client,
            pdf_base64=pdf_b64,
            pdf_filename=pdf_path.name,
            saida_ia_1=saida_1,
            saida_ia_2=saida_2,
            prompt_auditor=prompt_aud,
            prompt_ia_1=prompt_1,
            prompt_ia_2=prompt_2,
        )
        print(
            f"   Tokens: in={saida_aud['usage']['input_tokens']}, "
            f"out={saida_aud['usage']['output_tokens']}"
        )

        print("\n" + "═" * 60)
        print("VEREDITO DO AUDITOR")
        print("═" * 60)
        print(json.dumps(
            saida_aud["veredito_json"], ensure_ascii=False, indent=2
        ))

        if args.show_thinking:
            print("\n─── Thinking (raciocínio interno do auditor) ───")
            print(saida_aud["thinking_raw"])
    else:
        print("\n✅ Leitoras concordaram. Auditor não foi acionado.")
        print("\nResposta final (qualquer das duas):")
        print(json.dumps(
            saida_1["resposta_json"], ensure_ascii=False, indent=2
        ))

    return 0


if __name__ == "__main__":
    sys.exit(main())
