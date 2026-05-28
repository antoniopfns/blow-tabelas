#!/usr/bin/env python3
"""
stitch_espelho.py — pré-processador do espelho da ORBIT (v2: bandas).

Problema: linhas de apartamentos cortadas por quebra de página viram duas instâncias
no PDF stitched — uma faixa fina no fim de uma página (corte) e a linha COMPLETA
repetida no topo da próxima (comportamento típico do gerador). Resultado: opencv vê
duas instâncias e falha em detectar / OCR.

Solução (puro código, sem IA, vetorial):
  1. Para cada página, rasteriza em DPI baixo só para localizar conteúdo.
  2. Identifica **bandas** (linhas horizontais de conteúdo, separadas por gaps).
  3. Calcula a altura mediana de banda (global) — proxy da altura típica de uma
     linha de apartamentos.
  4. Para páginas não-últimas, se a ÚLTIMA banda tem altura < THIN_BAND_RATIO *
     mediana, descarta (é a faixa parcial do corte). Mesmo no topo de páginas
     não-primeiras.
  5. Cria um novo PDF de UMA página, com `show_pdf_page` preservando vetores,
     e insere um separador branco entre páginas para impedir que o opencv funda
     linhas adjacentes pela morfologia.

Uso:
  python tools/stitch_espelho.py --input ./input/espelho.pdf \\
      --output ./outputs/espelho-stitched.pdf [--dpi 150]
"""

import argparse
import sys

# ── Detecção de pixels de conteúdo ──
WHITE_THR = 240               # pixels grayscale ABAIXO disso são conteúdo
MIN_NONWHITE_PER_ROW = 30     # mínimo de pixels não-brancos por linha p/ contar

# ── Bandas e poda ──
MIN_GAP_PT = 2                # gaps menores entre linhas-de-conteúdo são absorvidos
THIN_BAND_RATIO = 0.55        # banda < 55% da mediana é "parcial" (cortada)

# ── Stitch ──
PAD_PT = 5                    # padding em torno da região de conteúdo (cada lado)
INTER_PAGE_GAP_PT = 5         # separador branco entre páginas (impede fusão opencv)


def log(msg: str) -> None:
    """Logs vão para stderr; stdout fica reservado a payloads (se houver)."""
    print(msg, file=sys.stderr)


def find_content_bands(page, dpi: int) -> tuple[list[tuple[int, int]], float]:
    """Retorna (bandas em pixels, zoom). Cada banda = (top_px, bot_px+1).

    Uma banda é uma sequência contígua de linhas com pelo menos
    MIN_NONWHITE_PER_ROW pixels de conteúdo, tolerando micro-gaps (< MIN_GAP_PT)
    para não quebrar uma linha de aptos por causa de um espaço fino entre quadrados.
    """
    import cv2
    import fitz  # noqa: F401  (mantido por simetria com render_pages)
    import numpy as np

    zoom = dpi / 72.0
    mat = fitz.Matrix(zoom, zoom)
    pix = page.get_pixmap(matrix=mat, alpha=False)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
    if pix.n == 4:
        img = img[:, :, :3]
    bgr = img[:, :, ::-1]
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    is_content_row = (gray < WHITE_THR).sum(axis=1) >= MIN_NONWHITE_PER_ROW

    # absorve gaps menores que MIN_GAP_PT
    min_gap_px = max(1, int(MIN_GAP_PT * zoom))
    bands: list[tuple[int, int]] = []
    n = len(is_content_row)
    i = 0
    while i < n:
        if not is_content_row[i]:
            i += 1
            continue
        j = i
        while j < n:
            if is_content_row[j]:
                j += 1
                continue
            # achou um gap; vê o tamanho até voltar a ter conteúdo
            k = j
            while k < n and not is_content_row[k]:
                k += 1
            if k - j < min_gap_px and k < n:
                j = k  # gap pequeno — absorve e continua a banda
            else:
                break
        bands.append((i, j))
        i = j + 1
    return bands, zoom


def prune_partial_bands(
    bands: list[tuple[int, int]],
    median_h_px: float,
    is_first: bool,
    is_last: bool,
    page_idx: int,
) -> list[tuple[int, int]]:
    """Descarta bandas finas (parciais) nas bordas da página, exceto onde proibido."""
    if not bands:
        return bands
    thr = THIN_BAND_RATIO * median_h_px
    kept = list(bands)
    # topo: descarta se NÃO for a primeira página e a primeira banda é parcial
    if not is_first and len(kept) > 1:
        top_h = kept[0][1] - kept[0][0]
        if top_h < thr:
            log(f"  página {page_idx+1}: descartada faixa parcial no TOPO "
                f"(altura {top_h}px < {thr:.0f}px, restam {len(kept)-1} bandas)")
            kept = kept[1:]
    # fundo: descarta se NÃO for a última página e a última banda é parcial
    if not is_last and len(kept) > 1:
        bot_h = kept[-1][1] - kept[-1][0]
        if bot_h < thr:
            log(f"  página {page_idx+1}: descartada faixa parcial no FIM "
                f"(altura {bot_h}px < {thr:.0f}px, restam {len(kept)-1} bandas)")
            kept = kept[:-1]
    return kept


def stitch(input_pdf: str, output_pdf: str, dpi: int) -> None:
    """Stitch vetorial com detecção por bandas e separador entre páginas."""
    import fitz
    import numpy as np

    log(f"Lendo {input_pdf} (detecção a {dpi} dpi)...")
    src = fitz.open(input_pdf)

    # 1ª passada: bandas por página
    per_page: list[tuple[int, list[tuple[int, int]], float]] = []  # (idx, bands, zoom)
    page_width: float | None = None
    for i, page in enumerate(src):
        if page_width is None:
            page_width = page.rect.width
        bands, zoom = find_content_bands(page, dpi)
        if not bands:
            log(f"  página {i+1}: sem conteúdo, ignorada")
            continue
        per_page.append((i, bands, zoom))

    if not per_page or page_width is None:
        src.close()
        raise RuntimeError("Nenhuma página com conteúdo detectado.")

    # mediana global de altura de banda (mais estável que por página)
    all_heights = [b[1] - b[0] for _, bs, _ in per_page for b in bs]
    median_h_px = float(np.median(all_heights))
    log(f"  altura mediana de banda (todas as páginas): {median_h_px:.0f} px "
        f"(de {len(all_heights)} bandas no total)")

    # 2ª passada: poda parciais nas bordas e calcula extents
    extents: list[tuple[int, float, float]] = []  # (page_idx, top_pt, bot_pt)
    n = len(per_page)
    for slot, (idx, bands, zoom) in enumerate(per_page):
        kept = prune_partial_bands(
            bands, median_h_px,
            is_first=(slot == 0),
            is_last=(slot == n - 1),
            page_idx=idx,
        )
        if not kept:
            log(f"  página {idx+1}: todas as bandas foram podadas; ignorada")
            continue
        top_px = kept[0][0]
        bot_px = kept[-1][1]
        page = src[idx]
        top_pt = max(0.0, top_px / zoom - PAD_PT)
        bot_pt = min(page.rect.height, bot_px / zoom + PAD_PT)
        extents.append((idx, top_pt, bot_pt))
        log(f"  página {idx+1}: {len(kept)} bandas mantidas; "
            f"conteúdo em [{top_pt:6.1f}pt → {bot_pt:6.1f}pt] "
            f"(altura {bot_pt-top_pt:.1f}pt)")

    if not extents:
        src.close()
        raise RuntimeError("Após poda, nenhuma página com conteúdo restou.")

    # 3ª passada: monta o PDF com separador branco entre páginas
    total_h = (
        sum(bot - top for _, top, bot in extents)
        + INTER_PAGE_GAP_PT * (len(extents) - 1)
    )
    log(f"  → página única: {page_width:.1f} x {total_h:.1f} pt "
        f"({len(extents)} fontes, separador {INTER_PAGE_GAP_PT}pt entre páginas)")

    dst = fitz.open()
    dst_page = dst.new_page(width=page_width, height=total_h)
    y = 0.0
    for k, (idx, top, bot) in enumerate(extents):
        h = bot - top
        target = fitz.Rect(0, y, page_width, y + h)
        clip = fitz.Rect(0, top, page_width, bot)
        dst_page.show_pdf_page(target, src, idx, clip=clip)
        y += h
        if k < len(extents) - 1:
            y += INTER_PAGE_GAP_PT  # gap branco — impede fusão pela morfologia opencv

    dst.save(output_pdf, garbage=4, deflate=True)
    src.close()
    dst.close()
    log(f"  ✓ salvo em {output_pdf}")


def main():
    ap = argparse.ArgumentParser(description="Stitching vetorial do espelho ORBIT (v2: bandas)")
    ap.add_argument("--input", required=True, help="PDF do espelho original")
    ap.add_argument("--output", required=True, help="PDF stitched de saída")
    ap.add_argument("--dpi", type=int, default=150, help="DPI de detecção (default 150)")
    args = ap.parse_args()

    try:
        stitch(args.input, args.output, args.dpi)
    except ImportError as e:
        log(f"ERRO: dependência ausente ({e}). Rode: pip install -r tools/requirements.txt")
        sys.exit(2)
    except Exception as e:  # noqa: BLE001
        log(f"ERRO no stitching: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
