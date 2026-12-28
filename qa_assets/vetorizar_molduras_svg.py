#!/usr/bin/env python3
"""
Vetoriza as 5 molduras ornamentais legadas (.webp) em SVGs puros de alta fidelidade:
  1. Gera `frame_overlay_*.svg` (320x460) em `parasita_aleatorio/assets/landing/`
  2. Gera `parasita_aleatorio/scripts/molduras-traced-paths.mjs` com os paths SVG
     dos cantos (160x160) para uso dinâmico com cores da Skin na Ficha (`t20-skins.mjs`).
"""

from pathlib import Path
import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MOLDURAS_DIR = ROOT / "parasita_aleatorio" / "assets" / "molduras"
LANDING_DIR = ROOT / "parasita_aleatorio" / "assets" / "landing"
TRACED_MJS = ROOT / "parasita_aleatorio" / "scripts" / "molduras-traced-paths.mjs"


def _carregar_mascara(path: Path, target_w: int, target_h: int, thresh: int = 90) -> np.ndarray:
    im = Image.open(path).convert("RGBA")
    arr = np.array(im)
    # Usa canal alpha se houver transparência real; senão luminância
    alpha = arr[:, :, 3]
    if alpha.min() < 250:
        gray = alpha
    else:
        gray = cv2.cvtColor(arr[:, :, :3], cv2.COLOR_RGB2GRAY)
    # Upscale 2x para traçado suave antes de reduzir para viewBox
    sw, sh = target_w * 2, target_h * 2
    resized = cv2.resize(gray, (sw, sh), interpolation=cv2.INTER_CUBIC)
    _, binary = cv2.threshold(resized, thresh, 255, cv2.THRESH_BINARY)
    return binary


def _contornos_para_path_d(binary: np.ndarray, scale_x: float, scale_y: float, epsilon: float = 1.4, min_area: float = 14.0) -> str:
    contours, _ = cv2.findContours(binary, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_TC89_KCOS)
    partes: list[str] = []
    for cnt in contours:
        area = abs(cv2.contourArea(cnt))
        if area < min_area:
            continue
        approx = cv2.approxPolyDP(cnt, epsilon, True)
        pts = approx.reshape(-1, 2)
        if len(pts) < 3:
            continue
        coords = [(round(float(x) * scale_x, 1), round(float(y) * scale_y, 1)) for x, y in pts]
        # Curvas quadráticas suaves usando pontos médios
        n = len(coords)
        m0x = round((coords[-1][0] + coords[0][0]) / 2, 1)
        m0y = round((coords[-1][1] + coords[0][1]) / 2, 1)
        cmds = [f"M{m0x},{m0y}"]
        for i in range(n):
            p = coords[i]
            nxt = coords[(i + 1) % n]
            mx = round((p[0] + nxt[0]) / 2, 1)
            my = round((p[1] + nxt[1]) / 2, 1)
            cmds.append(f"Q{p[0]},{p[1]} {mx},{my}")
        cmds.append("Z")
        partes.append("".join(cmds))
    return " ".join(partes)


def gerar_frame_overlay_svg(webp_name: str, out_svg_name: str, *, grad_stops: tuple[str, str, str], stroke_col: str, thresh: int = 90) -> int:
    src = MOLDURAS_DIR / webp_name
    binary = _carregar_mascara(src, 320, 460, thresh=thresh)
    d = _contornos_para_path_d(binary, 0.5, 0.5, epsilon=1.5, min_area=18.0)
    c1, c2, c3 = grad_stops
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="460" viewBox="0 0 320 460">'
        f'<defs><linearGradient id="fg" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0%" stop-color="{c1}"/><stop offset="50%" stop-color="{c2}"/><stop offset="100%" stop-color="{c3}"/>'
        f'</linearGradient></defs>'
        f'<path d="{d}" fill="url(#fg)" fill-rule="evenodd" stroke="{stroke_col}" stroke-width="0.9" stroke-linejoin="round"/>'
        f'</svg>\n'
    )
    out = LANDING_DIR / out_svg_name
    out.write_text(svg, encoding="utf-8")
    return len(svg.encode("utf-8"))


def gerar_canto_path(webp_name: str, thresh: int = 90) -> str:
    src = MOLDURAS_DIR / webp_name
    binary = _carregar_mascara(src, 160, 160, thresh=thresh)
    return _contornos_para_path_d(binary, 0.5, 0.5, epsilon=1.6, min_area=16.0)


def main() -> int:
    frames = [
        ("moldura_art_nouveau.webp", "frame_overlay_mucha.svg", ("#fbe9b0", "#d4a64a", "#8f651e"), "#1a1108", 85),
        ("moldura_barroca_real.webp", "frame_overlay_barroca.svg", ("#fae5a2", "#d19d3c", "#8c5f18"), "#1a1006", 85),
        ("moldura_coroa_vitoriana.webp", "frame_overlay_coroa.svg", ("#f8e6b4", "#cca048", "#825d1d"), "#160e08", 75),
        ("moldura_arabesco_simetrico.webp", "frame_overlay_arabesco.svg", ("#f5e4b8", "#c99b42", "#7d581a"), "#140c08", 85),
        ("moldura_filigrana_diagonal.webp", "frame_overlay_filigrana.svg", ("#f7ebd0", "#d4b06a", "#8e6d32"), "#140e08", 85),
    ]
    for webp, svg_name, stops, stroke, th in frames:
        sz = gerar_frame_overlay_svg(webp, svg_name, grad_stops=stops, stroke_col=stroke, thresh=th)
        print(f"  [OVERLAY] {svg_name:32s} <- {webp:34s} | {sz/1024:.1f} KB")

    cantos = [
        ("art_nouveau", "canto_art_nouveau.webp", 85),
        ("barroca_real", "canto_barroca_real.webp", 85),
        ("coroa_vitoriana", "canto_coroa_vitoriana.webp", 75),
        ("arabesco_simetrico", "canto_arabesco_simetrico.webp", 85),
        ("filigrana_diagonal", "canto_filigrana_diagonal.webp", 85),
    ]
    js_lines = [
        "/**",
        " * Paths SVG (viewBox 0 0 160 160) vetorizados diretamente das 5 molduras ornamentais legadas.",
        " * Gerado por qa_assets/vetorizar_molduras_svg.py — garante 100% de fidelidade entre Ficha e Carta.",
        " */",
        "export const TRACED_CORNER_PATHS_T20 = Object.freeze({",
    ]
    for fid, webp, th in cantos:
        d = gerar_canto_path(webp, thresh=th)
        js_lines.append(f'  {fid}: "{d}",')
        print(f"  [CANTO]   {fid:22s} <- {webp:34s} | {len(d)/1024:.1f} KB")
    js_lines.append("});\n")
    TRACED_MJS.write_text("\n".join(js_lines), encoding="utf-8")
    print(f"Salvo: {TRACED_MJS} ({TRACED_MJS.stat().st_size/1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
