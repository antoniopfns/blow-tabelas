"""Comparador determinístico entre saídas de Leitora 1 e Leitora 2."""
from dataclasses import dataclass, field
from typing import Optional

import config


CAMPOS_COMPARAVEIS = [
    "status", "tipologia", "valor", "area", "area_externa",
    "quant_vagas", "quant_quartos", "quant_banheiros", "quant_suites",
]


@dataclass
class Divergencia:
    """Uma divergência específica entre Leitora 1 e Leitora 2."""
    tipo: str  # "sucesso", "unidade_so_em_uma", "campo"
    chave_unidade: Optional[tuple] = None
    campo: Optional[str] = None
    valor_ia_1: Optional[object] = None
    valor_ia_2: Optional[object] = None
    descricao_humana: str = ""


@dataclass
class ResultadoComparacao:
    divergiram: bool
    divergencias: list = field(default_factory=list)
    unidades_concordantes: int = 0
    total_unidades_ia_1: int = 0
    total_unidades_ia_2: int = 0


def _chave_unidade(unidade: dict) -> tuple:
    """Constrói a chave de match para uma unidade. Usa (bloco, descricao).

    Se ambas as IAs retornarem `bloco: null`, a chave colapsa para
    (None, descricao), o que ainda funciona como identificador único.
    """
    return (unidade.get("bloco"), unidade.get("descricao"))


def _campos_iguais(campo: str, v1, v2) -> bool:
    """Compara dois valores aplicando tolerâncias para valor e área."""
    if v1 is None and v2 is None:
        return True
    if v1 is None or v2 is None:
        return False

    if campo == "valor":
        return abs(float(v1) - float(v2)) < config.TOLERANCIA_VALOR
    if campo in ("area", "area_externa"):
        return abs(float(v1) - float(v2)) < config.TOLERANCIA_AREA
    return v1 == v2


def comparar_resultados(saida_1: dict, saida_2: dict) -> ResultadoComparacao:
    """Compara duas saídas de leitoras e retorna ResultadoComparacao."""
    json_1 = saida_1["resposta_json"]
    json_2 = saida_2["resposta_json"]

    resultado = ResultadoComparacao(divergiram=False)

    # ─── 1. Comparar campo "sucesso" ───
    sucesso_1 = json_1.get("sucesso", False)
    sucesso_2 = json_2.get("sucesso", False)

    if sucesso_1 != sucesso_2:
        resultado.divergiram = True
        resultado.divergencias.append(Divergencia(
            tipo="sucesso",
            valor_ia_1=sucesso_1,
            valor_ia_2=sucesso_2,
            descricao_humana=f"sucesso difere: IA1={sucesso_1}, IA2={sucesso_2}",
        ))
        # Quando sucesso difere, não vale comparar unidades — divergência total
        return resultado

    # Se ambas falharam, "concordaram em falhar" — não dispara auditor
    if not sucesso_1:
        return resultado

    # ─── 2. Indexar unidades por chave ───
    unidades_1 = {_chave_unidade(u): u for u in json_1.get("data", [])}
    unidades_2 = {_chave_unidade(u): u for u in json_2.get("data", [])}

    resultado.total_unidades_ia_1 = len(unidades_1)
    resultado.total_unidades_ia_2 = len(unidades_2)

    chaves_1 = set(unidades_1.keys())
    chaves_2 = set(unidades_2.keys())

    # ─── 3. Unidades só vistas por uma das IAs ───
    for chave in chaves_1 - chaves_2:
        resultado.divergiram = True
        resultado.divergencias.append(Divergencia(
            tipo="unidade_so_em_uma",
            chave_unidade=chave,
            valor_ia_1=unidades_1[chave],
            descricao_humana=f"Unidade {chave} só foi vista pela IA 1",
        ))
    for chave in chaves_2 - chaves_1:
        resultado.divergiram = True
        resultado.divergencias.append(Divergencia(
            tipo="unidade_so_em_uma",
            chave_unidade=chave,
            valor_ia_2=unidades_2[chave],
            descricao_humana=f"Unidade {chave} só foi vista pela IA 2",
        ))

    # ─── 4. Unidades em ambas — comparar campo a campo ───
    for chave in chaves_1 & chaves_2:
        u1, u2 = unidades_1[chave], unidades_2[chave]
        unidade_tem_divergencia = False

        for campo in CAMPOS_COMPARAVEIS:
            v1, v2 = u1.get(campo), u2.get(campo)
            if not _campos_iguais(campo, v1, v2):
                resultado.divergiram = True
                unidade_tem_divergencia = True
                resultado.divergencias.append(Divergencia(
                    tipo="campo",
                    chave_unidade=chave,
                    campo=campo,
                    valor_ia_1=v1,
                    valor_ia_2=v2,
                    descricao_humana=(
                        f"Unidade {chave} campo '{campo}': "
                        f"IA1={v1!r}, IA2={v2!r}"
                    ),
                ))

        if not unidade_tem_divergencia:
            resultado.unidades_concordantes += 1

    return resultado


def imprimir_comparacao(resultado: ResultadoComparacao) -> None:
    """Imprime um resumo legível da comparação."""
    print("\n" + "═" * 60)
    print("RESULTADO DA COMPARAÇÃO")
    print("═" * 60)
    print(f"  Total IA 1: {resultado.total_unidades_ia_1} unidades")
    print(f"  Total IA 2: {resultado.total_unidades_ia_2} unidades")
    print(f"  Concordantes: {resultado.unidades_concordantes}")
    print(f"  Divergências: {len(resultado.divergencias)}")
    print(f"  → Aciona auditor? {'SIM' if resultado.divergiram else 'NÃO'}")

    if resultado.divergencias:
        print("\nDetalhes das divergências:")
        for i, div in enumerate(resultado.divergencias, 1):
            print(f"  {i}. [{div.tipo}] {div.descricao_humana}")
