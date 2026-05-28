#!/usr/bin/env python3
"""
color_analysis.py — análise de cor independente do espelho ORBIT.

Pipeline (estilo opencv/Pillow):
  1. Rasteriza cada página do espelho (PyMuPDF) a ~200 dpi.
  2. Detecta os quadrados coloridos via máscaras HSV + contornos (opencv).
  3. Lê o número do apartamento dentro de cada quadrado (OCR, pytesseract).
  4. Classifica a cor -> status (Verde=Disponível; Preto/Roxo=Vendido; senão REVISAR_MANUALMENTE).
  5. Emite no stdout um único JSON: { "mapa": {<num>: <status>}, "diagnostico": {...} }

NÃO altera o fluxo de valor/PAV/área — produz somente o mapa de status por número.
A cor vem 100% do opencv; a lista de descricoes do Claude (opcional) é usada apenas como
whitelist para filtrar ruído (swatches da legenda) e corrigir erros de OCR.

Uso:
  python tools/color_analysis.py --espelho ./input/espelho.pdf [--dpi 200]
      [--descricoes ./tmp/descricoes.json] [--debug-dir ./outputs/debug_cor]
"""

import argparse
import json
import os
import sys

# ── Mapa cor -> status (skill orbit-tabela, Etapa 6) ─────────────────────────
STATUS_DISPONIVEL = "Disponível"
STATUS_VENDIDO = "Vendido"
STATUS_REVISAR = "REVISAR_MANUALMENTE"

# ── Thresholds HSV (opencv: H 0-179, S 0-255, V 0-255) — editáveis p/ tuning ──
# Verde (Livre -> Disponível)
VERDE_H = (35, 85)
VERDE_S_MIN = 60
VERDE_V_MIN = 60
# Roxo / lavanda (Permutante -> Vendido)
ROXO_H = (120, 160)
ROXO_S_MIN = 30
ROXO_V_MIN = 50
# Preto (Vendida -> Vendido): escuro, independente do matiz
PRETO_V_MAX = 70

# ── Filtros de detecção de quadrado ──────────────────────────────────────────
MIN_AREA_PX = 400          # área mínima do contorno (a 200 dpi)
# Aspecto assimétrico: aceitamos retângulos achatados (largura > altura) porque
# linhas de apartamentos cortadas pela quebra de página têm metade da altura
# (aspect ~1.8). A whitelist do Claude filtra eventuais falsos positivos.
ASPECT_MIN = 0.45          # rejeita formas muito altas/finas
ASPECT_MAX = 2.10          # aceita formas até ~2x mais largas que altas
SAMPLE_FRAC = 0.5          # fração central do quadrado usada para amostrar a cor


def log(msg: str) -> None:
    """Logs vão para stderr; o stdout é reservado ao JSON de saída."""
    print(msg, file=sys.stderr)


def classify_color(h: float, s: float, v: float) -> str:
    """Classifica um pixel HSV (matiz dominante do quadrado) em status."""
    if v <= PRETO_V_MAX:
        return STATUS_VENDIDO  # preto / muito escuro
    if VERDE_H[0] <= h <= VERDE_H[1] and s >= VERDE_S_MIN and v >= VERDE_V_MIN:
        return STATUS_DISPONIVEL
    if ROXO_H[0] <= h <= ROXO_H[1] and s >= ROXO_S_MIN and v >= ROXO_V_MIN:
        return STATUS_VENDIDO  # roxo / lavanda (permutante)
    return STATUS_REVISAR


def dominant_hsv(hsv_patch):
    """Cor HSV dominante de um recorte: mediana de cada canal (robusta a texto/ruído)."""
    import numpy as np
    flat = hsv_patch.reshape(-1, 3)
    return (
        float(np.median(flat[:, 0])),
        float(np.median(flat[:, 1])),
        float(np.median(flat[:, 2])),
    )


def render_pages(pdf_path: str, dpi: int):
    """Rasteriza cada página do PDF em arrays BGR (opencv).

    Retorna (pages, doc): a lista de imagens BGR e o objeto Document do PyMuPDF,
    que fica aberto para permitir extração de texto vetorial em paralelo (mesmas
    coordenadas, sem rasterizar de novo). O chamador deve fechar o doc no fim.
    """
    import fitz  # PyMuPDF
    import numpy as np

    pages = []
    doc = fitz.open(pdf_path)
    zoom = dpi / 72.0
    mat = fitz.Matrix(zoom, zoom)
    for i, page in enumerate(doc):
        pix = page.get_pixmap(matrix=mat, alpha=False)
        img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
        if pix.n == 4:  # RGBA -> RGB
            img = img[:, :, :3]
        # PyMuPDF entrega RGB; opencv trabalha em BGR
        bgr = img[:, :, ::-1].copy()
        pages.append(bgr)
        log(f"  página {i+1}: {pix.width}x{pix.height}px")
    return pages, doc


def read_apto_from_pdf(page, x: int, y: int, w: int, h: int, dpi: int) -> str:
    """Lê dígitos do APTO extraindo texto vetorial do PDF na bbox (em px) dada.

    Vantagem sobre OCR: texto vetorial sempre legível, mesmo em quadrados
    cortados pela quebra de página onde a OCR falha por causa do tamanho/borda.
    Retorna "" se nenhum grupo de 3-4 dígitos for encontrado.
    """
    import re
    import fitz
    zoom = dpi / 72.0
    rect = fitz.Rect(x / zoom, y / zoom, (x + w) / zoom, (y + h) / zoom)
    text = page.get_textbox(rect)
    if not text:
        return ""
    cand = [n for n in re.findall(r"\d+", text) if 3 <= len(n) <= 4]
    return cand[0] if cand else ""


def detect_squares(bgr):
    """Detecta quadrados coloridos numa página. Retorna lista de (x, y, w, h)."""
    import cv2
    import numpy as np

    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)

    # máscara de "quadrado colorido": verde OU roxo OU preto
    verde = cv2.inRange(hsv, (VERDE_H[0], VERDE_S_MIN, VERDE_V_MIN), (VERDE_H[1], 255, 255))
    roxo = cv2.inRange(hsv, (ROXO_H[0], ROXO_S_MIN, ROXO_V_MIN), (ROXO_H[1], 255, 255))
    preto = cv2.inRange(hsv, (0, 0, 0), (179, 255, PRETO_V_MAX))
    mask = cv2.bitwise_or(cv2.bitwise_or(verde, roxo), preto)

    # fecha buracos do texto dentro do quadrado para o contorno pegar a célula inteira
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel, iterations=2)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    boxes = []
    for c in contours:
        area = cv2.contourArea(c)
        if area < MIN_AREA_PX:
            continue
        x, y, w, h = cv2.boundingRect(c)
        if w == 0 or h == 0:
            continue
        aspect = w / h
        if not (ASPECT_MIN <= aspect <= ASPECT_MAX):
            continue
        boxes.append((x, y, w, h))
    return boxes


def configure_tesseract() -> None:
    """Aponta o pytesseract para o binário do Tesseract (env, PATH ou locais padrão Windows)."""
    import shutil
    import pytesseract

    env_cmd = os.environ.get("TESSERACT_CMD")
    if env_cmd and os.path.isfile(env_cmd):
        pytesseract.pytesseract.tesseract_cmd = env_cmd
        return
    if shutil.which("tesseract"):
        return  # já está no PATH
    candidates = [
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Programs\Tesseract-OCR\tesseract.exe"),
    ]
    for c in candidates:
        if os.path.isfile(c):
            pytesseract.pytesseract.tesseract_cmd = c
            log(f"Tesseract localizado em: {c}")
            return


def ocr_numbers(bgr_patch) -> list[str]:
    """OCR de um recorte. Retorna TODOS os grupos de dígitos encontrados.

    A célula contém o número do apto E a área (ex.: '918 / 30m²'); por isso
    devolvemos todos os grupos e deixamos a escolha para pick_number(). Tenta as
    duas polaridades (texto escuro/claro) para cobrir quadrados verdes e pretos.
    """
    import re
    import cv2
    import pytesseract

    gray = cv2.cvtColor(bgr_patch, cv2.COLOR_BGR2GRAY)
    gray = cv2.resize(gray, None, fx=3.0, fy=3.0, interpolation=cv2.INTER_CUBIC)

    groups: list[str] = []
    config = "--psm 11 -c tessedit_char_whitelist=0123456789"
    for invert in (False, True):
        g = cv2.bitwise_not(gray) if invert else gray
        _, th = cv2.threshold(g, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        raw = pytesseract.image_to_string(th, config=config)
        groups += re.findall(r"\d+", raw)
    return groups


def pick_number(groups: list[str], known: set) -> str:
    """Escolhe o número do apto entre os grupos lidos.

    Aptos ORBIT têm 3 dígitos (101-918) ou 4 (1001-1816); áreas têm 2 dígitos
    (27/30/32/36/45/48), então filtramos por comprimento 3-4. Com whitelist,
    prioriza o grupo que casa (ou que encaixa por distância 1)."""
    cand = [g for g in groups if 3 <= len(g) <= 4]
    if not cand:
        return ""
    if known:
        for g in cand:
            if g in known:
                return g
        for g in cand:
            snapped = snap_to_known(g, known)
            if snapped in known:
                return snapped
    # sem whitelist: pega o grupo mais longo (tende a ser o número do apto)
    return max(cand, key=len)


def snap_to_known(num: str, known: set) -> str:
    """Encaixa o número lido no número válido mais próximo (corrige OCR)."""
    if not num or not known:
        return num
    if num in known:
        return num
    # mesmo comprimento + menor distância de Hamming
    candidates = [k for k in known if len(k) == len(num)]
    best, best_d = None, 99
    for k in candidates:
        d = sum(1 for a, b in zip(num, k) if a != b)
        if d < best_d:
            best, best_d = k, d
    if best is not None and best_d <= 1:
        return best
    return num


def analyze(espelho_path: str, dpi: int, known: set, debug_dir: str | None):
    import cv2
    import numpy as np

    configure_tesseract()

    if debug_dir:
        os.makedirs(debug_dir, exist_ok=True)

    mapa: dict[str, str] = {}
    counts = {STATUS_DISPONIVEL: 0, STATUS_VENDIDO: 0, STATUS_REVISAR: 0}
    sem_numero = 0
    fora_whitelist = 0
    total_quadrados = 0
    debug_records: list[dict] = []  # {num, status, h, s, v} quando debug_dir setado

    log(f"Rasterizando {espelho_path} @ {dpi} dpi...")
    pages, doc = render_pages(espelho_path, dpi)
    num_from_pdf = 0
    num_from_ocr = 0

    for pi, bgr in enumerate(pages):
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        boxes = detect_squares(bgr)
        log(f"  página {pi+1}: {len(boxes)} quadrados candidatos")
        for (x, y, w, h) in boxes:
            total_quadrados += 1
            # amostra de cor: fração central do quadrado
            mx, my = int(w * (1 - SAMPLE_FRAC) / 2), int(h * (1 - SAMPLE_FRAC) / 2)
            patch_hsv = hsv[y + my:y + h - my, x + mx:x + w - mx]
            if patch_hsv.size == 0:
                continue
            hh, ss, vv = dominant_hsv(patch_hsv)
            status = classify_color(hh, ss, vv)

            patch_bgr = bgr[y:y + h, x:x + w]

            # 1ª tentativa: texto vetorial do PDF na bbox (preciso, infalível em
            # quadrados cortados pela quebra de página onde a OCR falha)
            num = read_apto_from_pdf(doc[pi], x, y, w, h, dpi)
            if num and known:
                num = snap_to_known(num, known)
            if num:
                num_from_pdf += 1
            else:
                # fallback: OCR no recorte (necessário se PDF for raster, sem texto)
                num = pick_number(ocr_numbers(patch_bgr), known)
                if num:
                    num_from_ocr += 1

            if not num:
                sem_numero += 1
                continue
            if known and num not in known:
                fora_whitelist += 1
                continue

            # se o mesmo número aparecer 2x com status diferente -> REVISAR
            if num in mapa and mapa[num] != status:
                mapa[num] = STATUS_REVISAR
            else:
                mapa[num] = status

            if debug_dir:
                cv2.imwrite(os.path.join(debug_dir, f"p{pi+1}_{num}_{status}.png"), patch_bgr)
                debug_records.append(
                    {"num": num, "status": status,
                     "h": round(hh, 1), "s": round(ss, 1), "v": round(vv, 1)}
                )

    if debug_dir:
        with open(os.path.join(debug_dir, "_squares.json"), "w", encoding="utf-8") as f:
            json.dump(debug_records, f, ensure_ascii=False, indent=2)

    for st in mapa.values():
        counts[st] = counts.get(st, 0) + 1

    doc.close()

    diagnostico = {
        "total_quadrados_detectados": total_quadrados,
        "numeros_mapeados": len(mapa),
        "disponivel": counts[STATUS_DISPONIVEL],
        "vendido": counts[STATUS_VENDIDO],
        "revisar_manualmente": counts[STATUS_REVISAR],
        "quadrados_sem_numero": sem_numero,
        "quadrados_fora_whitelist": fora_whitelist,
        "numeros_via_pdf": num_from_pdf,
        "numeros_via_ocr": num_from_ocr,
    }
    return {"mapa": mapa, "diagnostico": diagnostico}


def main():
    parser = argparse.ArgumentParser(description="Análise de cor do espelho ORBIT (opencv + OCR)")
    parser.add_argument("--espelho", required=True, help="Caminho do PDF do espelho")
    parser.add_argument("--dpi", type=int, default=200, help="DPI de rasterização (default 200)")
    parser.add_argument("--descricoes", help="JSON com lista de descricoes conhecidas (whitelist)")
    parser.add_argument("--debug-dir", help="Pasta para salvar recortes de debug")
    args = parser.parse_args()

    known: set = set()
    if args.descricoes:
        try:
            with open(args.descricoes, "r", encoding="utf-8") as f:
                data = json.load(f)
            known = {str(d) for d in data}
            log(f"Whitelist: {len(known)} descricoes conhecidas")
        except Exception as e:  # noqa: BLE001
            log(f"Aviso: não consegui ler --descricoes ({e}); seguindo sem whitelist")

    try:
        result = analyze(args.espelho, args.dpi, known, args.debug_dir)
    except ImportError as e:
        log(f"ERRO: dependência ausente ({e}). Rode: pip install -r tools/requirements.txt")
        sys.exit(2)
    except Exception as e:  # noqa: BLE001
        log(f"ERRO na análise de cor: {e}")
        sys.exit(1)

    # única coisa no stdout: o JSON de resultado
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
