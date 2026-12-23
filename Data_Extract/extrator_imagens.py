import argparse
import hashlib
import io
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path
from typing import Any

import pymupdf
from PIL import Image

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
DEFAULT_PDF_DIR = BASE_DIR / "data"
DEFAULT_PDF = DEFAULT_PDF_DIR / "T20-Herois-de-Arton-v1-1.pdf"
DEFAULT_IMG_ROOT = PROJECT_ROOT / "assets" / "img" / "t20"


def _slug_livro(texto: str) -> str:
    norm = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", norm.lower()).strip("_")
    if slug.startswith("t20_"):
        slug = slug[4:]
    return slug or "livro"


def _nome_pasta_limpo(texto: str) -> str:
    limpo = re.sub(r'[<>:"/\\|?*]+', "", texto).strip()
    limpo = re.sub(r"\s+", " ", limpo)
    return limpo or "Livro"


def resolver_pdf_por_livro(livro: str) -> Path:
    """Resolve automaticamente o PDF em Data_Extract/data/ a partir do nome informado em --livro."""
    alvo_tokens = [t for t in _slug_livro(livro).split("_") if t not in {"de", "do", "da", "dos", "das", "t20"}]
    candidatos = sorted(DEFAULT_PDF_DIR.rglob("*.pdf"))
    melhor: Path | None = None
    melhor_score = 0
    for pdf in candidatos:
        stem_slug = _slug_livro(pdf.stem)
        score = sum(1 for tok in alvo_tokens if tok in stem_slug)
        if score == len(alvo_tokens) and score > melhor_score:
            melhor = pdf
            melhor_score = score
    if melhor is not None:
        return melhor
    disponiveis = "\n  - ".join(str(p.relative_to(PROJECT_ROOT)) for p in candidatos[:20])
    raise FileNotFoundError(
        f"Nenhum PDF encontrado em Data_Extract/data/ para --livro '{livro}'.\n"
        f"Informe --pdf explicitamente. PDFs disponíveis:\n  - {disponiveis}"
    )


def resolver_diretorio_saida(out_dir: Path | None, pdf_path: Path, livro: str | None = None) -> Path:
    if out_dir is not None:
        return out_dir
    nome_base = livro.strip() if (livro and livro.strip()) else pdf_path.stem
    return DEFAULT_IMG_ROOT / _nome_pasta_limpo(nome_base)


def _contar_repeticoes_xref(doc: pymupdf.Document, idx_ini: int, idx_fim: int) -> Counter[int]:
    """Conta em quantas páginas cada xref aparece para filtrar fundos/bordas repetitivos."""
    contagem: Counter[int] = Counter()
    for idx in range(idx_ini, idx_fim + 1):
        xrefs_pag = {img[0] for img in doc[idx].get_images(full=True)}
        for xref in xrefs_pag:
            contagem[xref] += 1
    return contagem


def _extrair_bytes_imagem(doc: pymupdf.Document, xref: int, smask: int) -> tuple[bytes, str, int, int]:
    """
    Extrai os bytes da imagem. Quando há soft mask (smask > 0), recompõe o canal alfa
    via Pixmap e salva como PNG para preservar transparência.
    """
    if smask > 0:
        pix_base = pymupdf.Pixmap(doc, xref)
        if pix_base.colorspace is None or pix_base.colorspace.n > 3:
            pix_base = pymupdf.Pixmap(pymupdf.csRGB, pix_base)
        pix_mask = pymupdf.Pixmap(doc, smask)
        pix_final = pymupdf.Pixmap(pix_base, pix_mask)
        return pix_final.tobytes("png"), "png", pix_final.width, pix_final.height

    info = doc.extract_image(xref)
    ext = str(info.get("ext", "png")).lower()
    if ext == "jpeg":
        ext = "jpg"
    return bytes(info["image"]), ext, int(info.get("width", 0)), int(info.get("height", 0))


def _aplicar_orientacao_ctm(
    img_bytes: bytes, ext: str, transform: tuple[float, ...] | None
) -> tuple[bytes, str]:
    """
    Aplica espelhamento horizontal (a < 0) ou vertical (d < 0) definido pela matriz
    CTM da imagem no PDF, evitando que ilustrações e páginas duplas saiam invertidas.
    """
    if not transform or len(transform) < 4:
        return img_bytes, ext
    flip_x = float(transform[0]) < 0
    flip_y = float(transform[3]) < 0
    if not flip_x and not flip_y:
        return img_bytes, ext

    with Image.open(io.BytesIO(img_bytes)) as im:
        out = im.copy()
        if flip_x:
            out = out.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        if flip_y:
            out = out.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        buf = io.BytesIO()
        if ext == "png" or out.mode in ("RGBA", "LA"):
            out.save(buf, format="PNG")
            return buf.getvalue(), "png"
        out.convert("RGB").save(buf, format="JPEG", quality=94)
        return buf.getvalue(), "jpg"


def _eh_imagem_em_branco(img_bytes: bytes) -> bool:
    """Retorna True se a imagem for 100% transparente, sólida uniforme ou >= 99% branca."""
    try:
        with Image.open(io.BytesIO(img_bytes)) as im:
            if im.mode in ("RGBA", "LA") or ("transparency" in im.info):
                rgba = im.convert("RGBA")
                _alpha_min, alpha_max = rgba.getchannel("A").getextrema()
                if alpha_max <= 3:
                    return True
                fundo = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
                rgb = Image.alpha_composite(fundo, rgba).convert("RGB")
            else:
                rgb = im.convert("RGB")

            if all(hi - lo <= 3 for lo, hi in rgb.getextrema()):
                return True

            amostra = rgb.resize((64, 64), Image.Resampling.BILINEAR).tobytes()
            total_px = 64 * 64
            brancos = sum(
                1
                for i in range(0, len(amostra), 3)
                if amostra[i] >= 248 and amostra[i + 1] >= 248 and amostra[i + 2] >= 248
            )
            return (brancos / total_px) >= 0.99
    except Exception:
        return False


def _combinar_horizontal(bytes_esq: bytes, bytes_dir: bytes) -> tuple[bytes, str, int, int]:
    """Une duas metades de ilustração de página dupla lado a lado preservando transparência se houver."""
    with Image.open(io.BytesIO(bytes_esq)) as im_e, Image.open(io.BytesIO(bytes_dir)) as im_d:
        tem_alfa = im_e.mode in ("RGBA", "LA") or im_d.mode in ("RGBA", "LA")
        modo = "RGBA" if tem_alfa else "RGB"
        esq = im_e.convert(modo)
        dir_ = im_d.convert(modo)

        if dir_.height != esq.height:
            nova_larg = max(1, round(dir_.width * (esq.height / dir_.height)))
            dir_ = dir_.resize((nova_larg, esq.height), Image.Resampling.LANCZOS)

        largura_total = esq.width + dir_.width
        altura_total = esq.height
        canvas = Image.new(modo, (largura_total, altura_total))
        canvas.paste(esq, (0, 0))
        canvas.paste(dir_, (esq.width, 0))

        buf = io.BytesIO()
        if tem_alfa:
            canvas.save(buf, format="PNG")
            return buf.getvalue(), "png", largura_total, altura_total
        canvas.save(buf, format="JPEG", quality=92)
        return buf.getvalue(), "jpg", largura_total, altura_total


def _eh_par_pagina_dupla(esq: dict[str, Any], dir_: dict[str, Any]) -> bool:
    """Verifica se duas imagens em páginas consecutivas (par -> ímpar) formam uma página dupla."""
    if esq["pagina_pdf"] % 2 != 0 or dir_["pagina_pdf"] != esq["pagina_pdf"] + 1:
        return False

    h_e, h_d = esq["altura"], dir_["altura"]
    if abs(h_e - h_d) > max(12, int(max(h_e, h_d) * 0.03)):
        return False

    rect_e = esq.get("rect")
    rect_d = dir_.get("rect")
    if not rect_e or not rect_d:
        return False

    w_pag_e, h_pag_e = esq["pag_size"]
    w_pag_d, h_pag_d = dir_["pag_size"]

    toca_borda_dir_esq = rect_e[2] >= w_pag_e * 0.88
    toca_borda_esq_dir = rect_d[0] <= w_pag_d * 0.12
    alinhado_y = (
        abs(rect_e[1] - rect_d[1]) <= max(h_pag_e, h_pag_d) * 0.06
        and abs(rect_e[3] - rect_d[3]) <= max(h_pag_e, h_pag_d) * 0.06
    )
    return toca_borda_dir_esq and toca_borda_esq_dir and alinhado_y


def extrair_imagens_pdf(
    pdf_path: Path,
    out_dir: Path | None = None,
    livro: str | None = None,
    inicio: int | None = None,
    fim: int | None = None,
    offset: int = 0,
    min_largura: int = 120,
    min_altura: int = 120,
    max_repeticoes: int = 4,
    prefixo: str = "",
    salvar_indice: bool = True,
    juntar_paginas_duplas: bool = True,
) -> dict[str, Any]:
    out_dir = resolver_diretorio_saida(out_dir, pdf_path, livro)
    doc = pymupdf.open(str(pdf_path))
    total_paginas = len(doc)

    pag_ini_pdf = (inicio + offset) if inicio is not None else 1
    pag_fim_pdf = (fim + offset) if fim is not None else total_paginas
    idx_ini = max(0, pag_ini_pdf - 1)
    idx_fim = min(total_paginas - 1, pag_fim_pdf - 1)

    if idx_ini > idx_fim:
        doc.close()
        raise ValueError(f"Intervalo de páginas inválido: PDF {pag_ini_pdf}..{pag_fim_pdf} (total {total_paginas})")

    out_dir.mkdir(parents=True, exist_ok=True)
    repeticoes = _contar_repeticoes_xref(doc, idx_ini, idx_fim) if max_repeticoes > 0 else Counter()

    xrefs_vistos: set[int] = set()
    hashes_vistos: set[str] = set()
    candidatos: list[dict[str, Any]] = []
    ignoradas_repetidas = 0
    ignoradas_pequenas = 0
    ignoradas_duplicadas = 0
    ignoradas_em_branco = 0

    for idx in range(idx_ini, idx_fim + 1):
        page = doc[idx]
        pag_pdf = idx + 1
        pag_leitor = pag_pdf - offset
        pag_size = (float(page.rect.width), float(page.rect.height))
        imagens_pag = page.get_images(full=True)
        transforms_pag: dict[int, tuple[float, ...]] = {}
        for info_t in page.get_image_info(xrefs=True):
            tx = int(info_t.get("xref") or 0)
            tr = info_t.get("transform")
            if tx and tr and tx not in transforms_pag:
                transforms_pag[tx] = tuple(tr)

        for img_info in imagens_pag:
            xref = int(img_info[0])
            smask = int(img_info[1])

            if xref in xrefs_vistos:
                ignoradas_duplicadas += 1
                continue
            xrefs_vistos.add(xref)

            if max_repeticoes > 0 and repeticoes.get(xref, 0) > max_repeticoes:
                ignoradas_repetidas += 1
                continue

            try:
                img_bytes, ext, largura, altura = _extrair_bytes_imagem(doc, xref, smask)
                img_bytes, ext = _aplicar_orientacao_ctm(img_bytes, ext, transforms_pag.get(xref))
            except Exception:
                continue

            if largura < min_largura or altura < min_altura:
                ignoradas_pequenas += 1
                continue

            if _eh_imagem_em_branco(img_bytes):
                ignoradas_em_branco += 1
                continue

            digest = hashlib.sha256(img_bytes).hexdigest()
            if digest in hashes_vistos:
                ignoradas_duplicadas += 1
                continue
            hashes_vistos.add(digest)

            rects = page.get_image_rects(xref)
            rect_tuple = (
                (float(rects[0].x0), float(rects[0].y0), float(rects[0].x1), float(rects[0].y1))
                if rects
                else None
            )

            candidatos.append(
                {
                    "bytes": img_bytes,
                    "ext": ext,
                    "largura": largura,
                    "altura": altura,
                    "pagina": pag_leitor,
                    "pagina_pdf": pag_pdf,
                    "tem_mascara": smask > 0,
                    "xref": xref,
                    "rect": rect_tuple,
                    "pag_size": pag_size,
                }
            )

    doc.close()

    # Agrupar e juntar ilustrações de páginas duplas (spreads)
    por_pag_pdf: dict[int, list[int]] = {}
    for i, item in enumerate(candidatos):
        por_pag_pdf.setdefault(item["pagina_pdf"], []).append(i)

    consumidos: set[int] = set()
    indice: list[dict[str, Any]] = []
    contador_por_pag: Counter[int] = Counter()
    spreads_unidos = 0

    if juntar_paginas_duplas:
        for pag_pdf in sorted(por_pag_pdf):
            if pag_pdf % 2 != 0 or (pag_pdf + 1) not in por_pag_pdf:
                continue
            for idx_e in por_pag_pdf[pag_pdf]:
                if idx_e in consumidos:
                    continue
                for idx_d in por_pag_pdf[pag_pdf + 1]:
                    if idx_d in consumidos:
                        continue
                    if _eh_par_pagina_dupla(candidatos[idx_e], candidatos[idx_d]):
                        esq = candidatos[idx_e]
                        dir_ = candidatos[idx_d]
                        img_bytes, ext, larg, alt = _combinar_horizontal(esq["bytes"], dir_["bytes"])
                        consumidos.add(idx_e)
                        consumidos.add(idx_d)
                        spreads_unidos += 1

                        p_e = max(0, esq["pagina"])
                        p_d = max(0, dir_["pagina"])
                        contador_por_pag[p_e] += 1
                        nome_arquivo = f"{prefixo}p{p_e:03d}_p{p_d:03d}_dupla{contador_por_pag[p_e]:02d}.{ext}"
                        (out_dir / nome_arquivo).write_bytes(img_bytes)

                        indice.append(
                            {
                                "arquivo": nome_arquivo,
                                "pagina": esq["pagina"],
                                "paginas": [esq["pagina"], dir_["pagina"]],
                                "pagina_pdf": esq["pagina_pdf"],
                                "largura": larg,
                                "altura": alt,
                                "ext": ext,
                                "tem_mascara": esq["tem_mascara"] or dir_["tem_mascara"],
                                "pagina_dupla": True,
                                "xrefs": [esq["xref"], dir_["xref"]],
                            }
                        )
                        break

    for i, item in enumerate(candidatos):
        if i in consumidos:
            continue
        p_fmt = max(0, item["pagina"])
        contador_por_pag[p_fmt] += 1
        nome_arquivo = f"{prefixo}p{p_fmt:03d}_img{contador_por_pag[p_fmt]:02d}.{item['ext']}"
        (out_dir / nome_arquivo).write_bytes(item["bytes"])

        indice.append(
            {
                "arquivo": nome_arquivo,
                "pagina": item["pagina"],
                "pagina_pdf": item["pagina_pdf"],
                "largura": item["largura"],
                "altura": item["altura"],
                "ext": item["ext"],
                "tem_mascara": item["tem_mascara"],
                "pagina_dupla": False,
                "xref": item["xref"],
            }
        )

    indice.sort(key=lambda r: (r["pagina_pdf"], r["arquivo"]))

    indice_path: Path | None = None
    if salvar_indice:
        indice_path = out_dir / "indice_imagens.json"
        indice_path.write_text(json.dumps(indice, ensure_ascii=False, indent=2), encoding="utf-8")

    return {
        "paginas_processadas": idx_fim - idx_ini + 1,
        "extraidas": len(indice),
        "paginas_duplas_unidas": spreads_unidos,
        "ignoradas_repetidas": ignoradas_repetidas,
        "ignoradas_pequenas": ignoradas_pequenas,
        "ignoradas_em_branco": ignoradas_em_branco,
        "ignoradas_duplicadas": ignoradas_duplicadas,
        "out_dir": str(out_dir),
        "indice_path": str(indice_path) if indice_path else None,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extrai imagens incorporadas de um PDF (do começo ao fim ou por intervalo) para assets/img/<livro>/"
    )
    parser.add_argument("--pdf", type=Path, default=None, help="Caminho para o PDF de origem (se omitido com --livro, resolve automaticamente em Data_Extract/data/)")
    parser.add_argument(
        "--livro",
        type=str,
        default=None,
        help="Nome do livro para a subpasta em assets/img/<livro>/ (padrão: nome do arquivo PDF)",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help="Diretório explícito opcional (sobrescreve assets/img/<livro>/)",
    )
    parser.add_argument("--inicio", type=int, default=None, help="Página inicial opcional (leitor); omitido = página 1")
    parser.add_argument("--fim", type=int, default=None, help="Página final opcional (leitor); omitido = última página")
    parser.add_argument("--offset", type=int, default=0, help="Deslocamento entre numeração do leitor e página física do PDF")
    parser.add_argument("--min-largura", type=int, default=120, help="Largura mínima em px para salvar (padrão: 120)")
    parser.add_argument("--min-altura", type=int, default=120, help="Altura mínima em px para salvar (padrão: 120)")
    parser.add_argument(
        "--max-repeticoes",
        type=int,
        default=4,
        help="Ignora imagens que se repetem em mais de N páginas (ex.: fundos/bordas). Use 0 para desativar.",
    )
    parser.add_argument("--prefixo", type=str, default="", help="Prefixo opcional nos nomes dos arquivos gerados")
    parser.add_argument("--nao-juntar-duplas", action="store_true", help="Desativa a junção automática de imagens em páginas duplas")
    parser.add_argument("--sem-indice", action="store_true", help="Não gera o arquivo indice_imagens.json")
    args = parser.parse_args()

    if args.pdf is not None:
        pdf_path = args.pdf
    elif args.livro:
        pdf_path = resolver_pdf_por_livro(args.livro)
    else:
        pdf_path = DEFAULT_PDF

    if not pdf_path.exists():
        print(f"PDF não encontrado em: {pdf_path}")
        return

    print(f"PDF selecionado: {pdf_path.name}")
    resumo = extrair_imagens_pdf(
        pdf_path=pdf_path,
        out_dir=args.out_dir,
        livro=args.livro,
        inicio=args.inicio,
        fim=args.fim,
        offset=args.offset,
        min_largura=args.min_largura,
        min_altura=args.min_altura,
        max_repeticoes=args.max_repeticoes,
        prefixo=args.prefixo,
        salvar_indice=not args.sem_indice,
        juntar_paginas_duplas=not args.nao_juntar_duplas,
    )
    print(f"Páginas processadas: {resumo['paginas_processadas']}")
    print(f"Imagens extraídas: {resumo['extraidas']} (páginas duplas unidas: {resumo['paginas_duplas_unidas']})")
    print(
        f"Ignoradas -> repetidas: {resumo['ignoradas_repetidas']} | "
        f"pequenas: {resumo['ignoradas_pequenas']} | "
        f"em branco: {resumo['ignoradas_em_branco']} | "
        f"duplicadas: {resumo['ignoradas_duplicadas']}"
    )
    print(f"Diretório de saída: {resumo['out_dir']}")
    if resumo["indice_path"]:
        print(f"Índice gerado: {resumo['indice_path']}")


if __name__ == "__main__":
    main()
