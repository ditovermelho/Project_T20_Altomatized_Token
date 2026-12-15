import argparse
import json
import re
import unicodedata
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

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


def converter_para_webp_quadrado(
    origem: Path,
    destino: Path,
    tamanho: int = 670,
    modo_recorte: str = "auto",
    qualidade: int = 90,
) -> tuple[int, int]:
    """
    Redimensiona uma imagem para tamanho x tamanho (padrão 670x670px) e salva em .webp.
    - 'auto' (padrão): se a borda for transparente usa 'contain'; se tiver fundo sólido uniforme
      estende a cor do fundo até 670x670 sem lacunas nem cortes ('borda'); se tiver fundo
      texturizado/cênico usa 'cover' (preenchimento total sem lacunas).
    - 'cover': preenche o quadrado com recorte centralizado (zero lacunas).
    - 'borda': estende a cor mediana das bordas para preencher o quadrado sem cortar o objeto.
    - 'contain': preserva 100% da silhueta centralizada em canvas RGBA transparente.
    """
    with Image.open(origem) as im:
        im_orientada = ImageOps.exif_transpose(im)
        rgba = im_orientada.convert("RGBA")

        modo_efetivo = modo_recorte
        cor_fundo = (0, 0, 0, 0)
        if modo_recorte in ("auto", "borda"):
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

        destino.parent.mkdir(parents=True, exist_ok=True)
        saida.save(destino, format="WEBP", quality=qualidade, method=6)
        return saida.width, saida.height


def processar_diretorio_icones(
    origem_dir: Path,
    destino_dir: Path = DEFAULT_DEST_DIR,
    tamanho: int = 670,
    modo_recorte: str = "auto",
    qualidade: int = 90,
    sobrescrever: bool = False,
    fila_path: Path | None = None,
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
    parser.add_argument("--tamanho", type=int, default=670, help="Dimensão quadrada em px (padrão: 670)")
    parser.add_argument(
        "--modo-recorte",
        type=str,
        choices=["auto", "cover", "borda", "contain"],
        default="auto",
        help="auto (padrão: estende fundo sólido ou usa cover sem lacunas; mantém alpha se transparente), cover, borda ou contain",
    )
    parser.add_argument("--qualidade", type=int, default=90, help="Qualidade WebP 1..100 (padrão: 90)")
    parser.add_argument("--sobrescrever", action="store_true", help="Reprocessa arquivos .webp já existentes no destino")
    parser.add_argument(
        "--fila",
        type=Path,
        default=None,
        help="Opcional: caminho de image_queue/fila_imagens_*.json para auditar ícones prontos vs. faltantes",
    )
    args = parser.parse_args()

    res = processar_diretorio_icones(
        origem_dir=args.origem,
        destino_dir=args.destino,
        tamanho=args.tamanho,
        modo_recorte=args.modo_recorte,
        qualidade=args.qualidade,
        sobrescrever=args.sobrescrever,
        fila_path=args.fila,
    )
    print(f"Imagens encontradas na origem: {res['encontrados_origem']}")
    print(f"Convertidas ({args.tamanho}x{args.tamanho} .webp): {res['convertidos']} | Puladas: {res['pulados']}")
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
