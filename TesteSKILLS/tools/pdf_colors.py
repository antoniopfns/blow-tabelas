"""
Tool genérica: extract_pdf_table_with_colors

Extrai tabelas de um PDF e, para cada linha, retorna a cor RGB dominante dos
caracteres da coluna âncora. Útil quando o status (ou outro atributo semântico)
é codificado pela COR DO TEXTO. NÃO sabe o que cada cor significa — só devolve
o RGB bruto; o mapeamento (ex.: vermelho = vendido) vive na skill.

Uso:
    py tools/pdf_colors.py --pdf <arquivo.pdf> [--anchor-keyword APTO]
Saída: JSON {"tables": [{"page", "header": [...], "rows": [{"cells", "anchor_color"}]}]}
"""
import sys
import json
import argparse
from collections import Counter

try:
    import pdfplumber
except ImportError:
    print(json.dumps({"error": "pdfplumber não instalado. Rode: py -m pip install -r tools/requirements.txt"}))
    sys.exit(1)

BRANCO = (1.0, 1.0, 1.0)
DEFAULT_ANCHOR_KEYWORDS = ["APTO", "UNIDADE", "APARTAMENTO"]


def _norm_color(col):
    """Normaliza a cor do pdfplumber para uma tupla RGB de 3 floats (ou None).

    pdfplumber pode dar: None, escalar (cinza), ou tupla/lista (RGB/CMYK).
    """
    if col is None:
        return None
    if isinstance(col, (int, float)):
        g = round(float(col), 3)
        return (g, g, g)
    if isinstance(col, (list, tuple)):
        vals = [round(float(x), 3) for x in col]
        if len(vals) == 1:
            return (vals[0], vals[0], vals[0])
        if len(vals) >= 3:
            return tuple(vals[:3])
    return None


def _chars_in_bbox(bbox, chars):
    if bbox is None:
        return []
    x0, top, x1, bottom = bbox
    return [
        c for c in chars
        if x0 <= c["x0"] <= x1 and top <= c["top"] <= bottom
    ]


def _cell_text(bbox, chars):
    return "".join(c["text"] for c in _chars_in_bbox(bbox, chars)).strip()


def _dominant_color(chars_list, ignore=None):
    ignore = ignore or {BRANCO}
    cores = Counter()
    for c in chars_list:
        col = _norm_color(c.get("non_stroking_color"))
        if col is None or col in ignore:
            continue
        cores[col] += 1
    if not cores:
        return None
    return cores.most_common(1)[0][0]


def _find_header_and_anchor(rows, page_chars, anchor_keyword):
    """Header = primeira row (entre as 5 primeiras) com 2+ células textuais.
    Anchor = índice da coluna cujo header bate (case-insensitive) com a keyword.
    """
    targets = [anchor_keyword.upper()] if anchor_keyword else DEFAULT_ANCHOR_KEYWORDS
    for ri, row in enumerate(rows[:5]):
        cell_texts = [_cell_text(b, page_chars) for b in row.cells]
        non_empty = [t for t in cell_texts if t]
        if len(non_empty) < 2:
            continue
        for ci, t in enumerate(cell_texts):
            if t.upper() in targets:
                return ri, ci, cell_texts
    return None, None, []


def extract(pdf_path: str, color_anchor_column_keyword: str = None) -> dict:
    result = {"tables": []}
    with pdfplumber.open(pdf_path) as pdf:
        for pi, page in enumerate(pdf.pages):
            tables_found = page.find_tables()
            if not tables_found:
                continue
            page_chars = page.chars
            for tbl in tables_found:
                rows = tbl.rows
                header_idx, anchor_idx, header_texts = _find_header_and_anchor(
                    rows, page_chars, color_anchor_column_keyword
                )
                if header_idx is None:
                    continue
                out_rows = []
                for row in rows[header_idx + 1:]:
                    cells = row.cells
                    cells_txt = [_cell_text(b, page_chars) for b in cells]
                    if not any(cells_txt):
                        continue
                    anchor_color = None
                    if anchor_idx is not None and anchor_idx < len(cells):
                        anchor_color = _dominant_color(_chars_in_bbox(cells[anchor_idx], page_chars))
                    out_rows.append({
                        "cells": cells_txt,
                        "anchor_color": list(anchor_color) if anchor_color else None,
                    })
                result["tables"].append({
                    "page": pi + 1,
                    "header": header_texts,
                    "rows": out_rows,
                })
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--pdf", required=True)
    parser.add_argument("--anchor-keyword", default=None)
    args = parser.parse_args()
    print(json.dumps(extract(args.pdf, args.anchor_keyword), ensure_ascii=False))
