import argparse
import json
import re
import shutil
import subprocess
import tempfile
import unicodedata
from collections import deque
from pathlib import Path
from typing import Any

from PIL import Image, ImageFilter, ImageOps

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DEST_DIR = PROJECT_ROOT / "assets" / "img" / "icones_webp"
EXTENSOES_IMAGEM = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


def _analisar_borda(rgba: Image.Image) -> tuple[bool, bool, tuple[int, int, int, int]]:
    """
    Analisa os pixels da borda da imagem.
    Retorna (borda_transparente, borda_uniforme, cor_mediana_rgba).
    """
    w, h = rgba.size
    px = rgba.load()
    amostra: list[tuple[int, int, int, int]] = []
    passo_x = max(1, w // 32)
    passo_y = max(1, h // 32)
    for x in range(0, w, passo_x):
        amostra.append(px[x, 0])
        amostra.append(px[x, h - 1])
    for y in range(0, h, passo_y):
        amostra.append(px[0, y])
        amostra.append(px[w - 1, y])

    if not amostra:
        return True, True, (0, 0, 0, 0)

    transp = sum(1 for _r, _g, _b, a in amostra if a < 250)
    if transp / len(amostra) >= 0.40:
        return True, True, (0, 0, 0, 0)

    rs = sorted(p[0] for p in amostra)
    gs = sorted(p[1] for p in amostra)
    bs = sorted(p[2] for p in amostra)
    meio = len(amostra) // 2
    med = (rs[meio], gs[meio], bs[meio], 255)

    # Usa percentis 10%..90% para ignorar eventuais ruídos isolados na borda
    p10 = int(len(amostra) * 0.10)
    p90 = min(len(amostra) - 1, int(len(amostra) * 0.90))
    uniforme = (
        (rs[p90] - rs[p10]) <= 24
        and (gs[p90] - gs[p10]) <= 24
        and (bs[p90] - bs[p10]) <= 24
    )
    return False, uniforme, med


def slugify(texto: str) -> str:
    norm = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", norm.lower()).strip("_")
    return slug or "icone_sem_nome"


def remover_fundo_sem_perda(
    rgba: Image.Image,
    tolerancia: int = 14,
    suavizar_borda: bool = True,
) -> Image.Image:
    """
    Remove o fundo sólido/uniforme a partir das 4 bordas usando flood-fill BFS estrito,
    sem tocar em detalhes internos e preservando 100% da resolução e qualidade dos pixels do objeto.
    """
    im = rgba.convert("RGBA").copy()
    w, h = im.size
    if w < 2 or h < 2:
        return im
    px = im.load()

    # Coleta cores de referência da borda (cantos + perímetro)
    visitado = bytearray(w * h)
    fila: deque[tuple[int, int, int, int, int]] = deque()

    def _enfileirar_borda(x: int, y: int) -> None:
        idx = y * w + x
        if visitado[idx]:
            return
        r, g, b, a = px[x, y]
        if a == 0:
            visitado[idx] = 1
            fila.append((x, y, r, g, b))
            return
        visitado[idx] = 1
        fila.append((x, y, r, g, b))

    # Amostra cor mediana das bordas para evitar invadir o objeto se ele encostar na borda
    borda_transp, borda_unif, cor_med = _analisar_borda(im)
    if borda_transp:
        return im
    mr, mg, mb, _ = cor_med
    tol = max(1, int(tolerancia))
    tol_semente = max(tol, 24) if borda_unif else tol

    for x in range(w):
        for y in (0, h - 1):
            r, g, b, a = px[x, y]
            if a == 0 or (abs(r - mr) <= tol_semente and abs(g - mg) <= tol_semente and abs(b - mb) <= tol_semente):
                _enfileirar_borda(x, y)
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, a = px[x, y]
            if a == 0 or (abs(r - mr) <= tol_semente and abs(g - mg) <= tol_semente and abs(b - mb) <= tol_semente):
                _enfileirar_borda(x, y)

    removido = bytearray(w * h)
    while fila:
        x, y, _sr, _sg, _sb = fila.popleft()
        idx = y * w + x
        removido[idx] = 1
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if visitado[nidx]:
                    continue
                nr, ng, nb, na = px[nx, ny]
                # Compara ESTRITAMENTE com a cor mediana da borda (mr, mg, mb) para nunca derivar para dentro do objeto
                if na == 0 or (
                    abs(nr - mr) <= tol and abs(ng - mg) <= tol and abs(nb - mb) <= tol
                ):
                    visitado[nidx] = 1
                    fila.append((nx, ny, nr, ng, nb))

    # Suavização leve (1px) apenas nos pixels de fronteira com cor próxima ao fundo
    if suavizar_borda:
        tol_borda = tol * 2
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                idx = y * w + x
                if removido[idx]:
                    continue
                if removido[idx - 1] or removido[idx + 1] or removido[idx - w] or removido[idx + w]:
                    r, g, b, a = px[x, y]
                    dist = max(abs(r - mr), abs(g - mg), abs(b - mb))
                    if dist <= tol_borda and a > 0:
                        fator = dist / float(tol_borda)
                        px[x, y] = (r, g, b, int(a * fator))

    return im


def _imagem_tem_transparencia_real(rgba: Image.Image) -> bool:
    """Retorna True somente se existir ao menos um pixel com alpha < 255."""
    alpha_min, _alpha_max = rgba.getchannel("A").getextrema()
    return int(alpha_min) < 255


PERFIS_DIMENSAO = {
    "icone": 670,
    "token": 300,
    "token-grande": 600,
    "original": 0,
}


def _salvar_webp_squoosh(
    saida: Image.Image,
    destino: Path,
    qualidade: int,
    lossless: bool,
    icc_profile: bytes | None = None,
) -> None:
    """
    Salva WebP com qualidade/compressão equivalente ao Squoosh:
    - Converte para RGB quando a imagem é 100% opaca (evita canal alfa morto que infla 15–30%).
    - Remove metadados EXIF/XMP/ICC desnecessários no modo lossy (igual Squoosh padrão) para reduzir tamanho.
    - Usa `cwebp` (libwebp nativo com `-q <qualidade> -m 6 -pass 6 -sns 50 -f 60 -af -sharp_yuv -alpha_q 100`)
      automaticamente se disponível no PATH; caso contrário usa Pillow `method=6`.
    """
    tem_alpha = _imagem_tem_transparencia_real(saida)
    img_final = saida if tem_alpha else saida.convert("RGB")

    cwebp_bin = shutil.which("cwebp")
    if cwebp_bin:
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            tmp_png = Path(tmp.name)
        try:
            img_final.save(tmp_png, format="PNG", compress_level=1)
            if lossless:
                cmd = [cwebp_bin, "-quiet", "-lossless", "-z", "9", "-exact", str(tmp_png), "-o", str(destino)]
            else:
                cmd = [
                    cwebp_bin, "-quiet",
                    "-q", str(qualidade),
                    "-m", "6",
                    "-pass", "6",
                    "-sns", "50",
                    "-f", "60",
                    "-af",
                    "-sharp_yuv",
                    "-alpha_q", "100",
                    "-mt",
                    str(tmp_png), "-o", str(destino),
                ]
            res = subprocess.run(cmd, capture_output=True, text=True)
            if res.returncode == 0 and destino.exists():
                return
        finally:
            tmp_png.unlink(missing_ok=True)

    webp_kwargs: dict[str, Any] = {
        "format": "WEBP",
        "method": 6,
        "alpha_quality": 100,
    }
    if lossless:
        if icc_profile:
            webp_kwargs["icc_profile"] = icc_profile
        img_final.save(destino, lossless=True, quality=100, exact=True, **webp_kwargs)
    else:
        img_final.save(destino, quality=qualidade, exact=False, **webp_kwargs)


def converter_para_webp_quadrado(
    origem: Path,
    destino: Path,
    tamanho: int = 670,
    modo_recorte: str = "auto",
    qualidade: int = 82,
    remover_fundo: bool = False,
    tolerancia_fundo: int = 14,
    lossless: bool = False,
    manter_resolucao: bool = False,
) -> tuple[int, int]:
    """
    Converte uma imagem para .webp (ou .png se destino terminar em .png) com perfil
    de compressão estilo Squoosh (RGB quando opaca, Sharp YUV via cwebp se disponível,
    preservação de perfil ICC e nitidez pós-downscale).
    """
    with Image.open(origem) as im:
        icc_profile = im.info.get("icc_profile")
        im_orientada = ImageOps.exif_transpose(im)
        orig_w, orig_h = im_orientada.size
        rgba = im_orientada.convert("RGBA")

        if remover_fundo:
            rgba = remover_fundo_sem_perda(rgba, tolerancia=tolerancia_fundo, suavizar_borda=True)

        if manter_resolucao:
            saida = rgba
            houve_downscale = False
        else:
            houve_downscale = orig_w > tamanho or orig_h > tamanho
            modo_efetivo = "contain" if remover_fundo else modo_recorte
            cor_fundo = (0, 0, 0, 0)
            if not remover_fundo and modo_recorte in ("auto", "borda"):
                borda_transp, borda_unif, cor_med = _analisar_borda(rgba)
                if modo_recorte == "auto":
                    if borda_transp:
                        modo_efetivo = "contain"
                        cor_fundo = (0, 0, 0, 0)
                    elif borda_unif:
                        modo_efetivo = "borda"
                        cor_fundo = cor_med
                    else:
                        modo_efetivo = "cover"
                else:
                    cor_fundo = (0, 0, 0, 0) if borda_transp else cor_med

            if modo_efetivo == "cover":
                saida = ImageOps.fit(
                    rgba,
                    (tamanho, tamanho),
                    method=Image.Resampling.LANCZOS,
                    centering=(0.5, 0.5),
                )
            else:
                copia = rgba.copy()
                copia.thumbnail((tamanho, tamanho), Image.Resampling.LANCZOS)
                saida = Image.new("RGBA", (tamanho, tamanho), cor_fundo)
                offset_x = (tamanho - copia.width) // 2
                offset_y = (tamanho - copia.height) // 2
                saida.paste(copia, (offset_x, offset_y), copia)

        # Compensa o leve amaciamento do LANCZOS em downscale mantendo nitidez estilo Squoosh
        if houve_downscale and not lossless:
            alpha_orig = saida.getchannel("A")
            rgb_sharp = saida.convert("RGB").filter(ImageFilter.UnsharpMask(radius=0.6, percent=35, threshold=2))
            saida = rgb_sharp.convert("RGBA")
            saida.putalpha(alpha_orig)

        destino.parent.mkdir(parents=True, exist_ok=True)
        if destino.suffix.lower() == ".png":
            saida.save(destino, format="PNG", compress_level=6)
        else:
            _salvar_webp_squoosh(saida, destino, qualidade=qualidade, lossless=lossless, icc_profile=icc_profile)
        return saida.width, saida.height


def processar_diretorio_icones(
    origem_dir: Path,
    destino_dir: Path = DEFAULT_DEST_DIR,
    tamanho: int = 670,
    modo_recorte: str = "auto",
    qualidade: int = 90,
    sobrescrever: bool = False,
    fila_path: Path | None = None,
    remover_fundo: bool = False,
    tolerancia_fundo: int = 14,
    lossless: bool = False,
    manter_resolucao: bool = False,
) -> dict[str, Any]:
    if not origem_dir.exists():
        raise FileNotFoundError(f"Diretório de origem não encontrado: {origem_dir}")

    destino_dir.mkdir(parents=True, exist_ok=True)
    arquivos_origem = sorted(
        p for p in origem_dir.iterdir() if p.is_file() and p.suffix.lower() in EXTENSOES_IMAGEM
    )

    convertidos = 0
    pulados = 0
    erros: list[str] = []

    for arq in arquivos_origem:
        nome_webp = f"{slugify(arq.stem)}.webp"
        dest_arq = destino_dir / nome_webp
        if dest_arq.exists() and not sobrescrever:
            pulados += 1
            continue
        try:
            converter_para_webp_quadrado(
                origem=arq,
                destino=dest_arq,
                tamanho=tamanho,
                modo_recorte=modo_recorte,
                qualidade=qualidade,
                remover_fundo=remover_fundo,
                tolerancia_fundo=tolerancia_fundo,
                lossless=lossless,
                manter_resolucao=manter_resolucao,
            )
            convertidos += 1
        except Exception as exc:
            erros.append(f"{arq.name}: {exc}")

    faltantes_fila: list[str] = []
    presentes_fila = 0
    total_fila = 0
    if fila_path is not None and fila_path.exists():
        fila = json.loads(fila_path.read_text(encoding="utf-8"))
        if isinstance(fila, list):
            total_fila = len(fila)
            for item in fila:
                arq_esperado = str(item.get("arquivo_saida", "")).strip()
                if not arq_esperado:
                    continue
                if (destino_dir / arq_esperado).exists():
                    presentes_fila += 1
                else:
                    faltantes_fila.append(arq_esperado)

    return {
        "origem": str(origem_dir),
        "destino": str(destino_dir),
        "encontrados_origem": len(arquivos_origem),
        "convertidos": convertidos,
        "pulados": pulados,
        "erros": erros,
        "total_fila": total_fila,
        "presentes_fila": presentes_fila,
        "faltantes_fila": faltantes_fila,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Pós-processa ícones gerados externamente para 670x670px em .webp (padrão Foundry VTT)."
    )
    parser.add_argument("--origem", type=Path, required=True, help="Pasta com as imagens brutas (.png/.jpg/.webp)")
    parser.add_argument(
        "--destino",
        type=Path,
        default=DEFAULT_DEST_DIR,
        help="Pasta de saída .webp (padrão: assets/img/icones_webp)",
    )
    parser.add_argument(
        "--perfil",
        type=str,
        choices=["icone", "token", "token-grande", "original"],
        default="icone",
        help="Perfil de dimensão: icone (670x670), token (300x300), token-grande (600x600) ou original (sem redimensionar)",
    )
    parser.add_argument("--tamanho", type=int, default=None, help="Dimensão quadrada em px (sobrescreve --perfil)")
    parser.add_argument(
        "--modo-recorte",
        type=str,
        choices=["auto", "cover", "borda", "contain"],
        default="auto",
        help="auto (padrão: estende fundo sólido ou usa cover sem lacunas; mantém alpha se transparente), cover, borda ou contain",
    )
    parser.add_argument("--qualidade", type=int, default=75, help="Qualidade WebP 1..100 (padrão: 75 — igual Squoosh padrão)")
    parser.add_argument("--remover-fundo", action="store_true", help="Remove fundo sólido a partir das bordas sem perda de detalhes internos")
    parser.add_argument("--tolerancia-fundo", type=int, default=14, help="Tolerância RGB da remoção de fundo (padrão: 14)")
    parser.add_argument("--lossless", action="store_true", help="Salva WebP sem perda (lossless=True, exact=True)")
    parser.add_argument("--manter-resolucao", action="store_true", help="Mantém exatamente a resolução original sem redimensionar")
    parser.add_argument("--sobrescrever", action="store_true", help="Reprocessa arquivos .webp já existentes no destino")
    parser.add_argument(
        "--fila",
        type=Path,
        default=None,
        help="Opcional: caminho de image_queue/fila_imagens_*.json para auditar ícones prontos vs. faltantes",
    )
    args = parser.parse_args()

    manter_res_efetivo = args.manter_resolucao or args.perfil == "original"
    tamanho_efetivo = args.tamanho if args.tamanho is not None else (PERFIS_DIMENSAO.get(args.perfil, 670) or 670)

    res = processar_diretorio_icones(
        origem_dir=args.origem,
        destino_dir=args.destino,
        tamanho=tamanho_efetivo,
        modo_recorte=args.modo_recorte,
        qualidade=args.qualidade,
        sobrescrever=args.sobrescrever,
        fila_path=args.fila,
        remover_fundo=args.remover_fundo,
        tolerancia_fundo=args.tolerancia_fundo,
        lossless=args.lossless or args.remover_fundo,
        manter_resolucao=manter_res_efetivo,
    )
    dim_label = "original" if manter_res_efetivo else f"{tamanho_efetivo}x{tamanho_efetivo}"
    motor_webp = "cwebp (libwebp Squoosh)" if shutil.which("cwebp") else "Pillow (instale Google.Libwebp para cwebp nativo)"
    print(f"Motor WebP: {motor_webp}")
    print(f"Imagens encontradas na origem: {res['encontrados_origem']}")
    print(f"Convertidas ({dim_label} .webp): {res['convertidos']} | Puladas: {res['pulados']}")
    print(f"Destino: {res['destino']}")
    if res["erros"]:
        print(f"Erros ({len(res['erros'])}):")
        for e in res["erros"]:
            print(f"  [ERRO] {e}")
    if res["total_fila"]:
        print(f"Conferência da fila: {res['presentes_fila']}/{res['total_fila']} prontos")
        if res["faltantes_fila"]:
            print("Faltantes:", ", ".join(res["faltantes_fila"]))


if __name__ == "__main__":
    main()
