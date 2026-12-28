#!/usr/bin/env python3
"""
Conversão em lote de ativos gráficos para WebP respeitando as regras por categoria:
  - mapas     : resolução original (sem resize), RGB, WebP q=75 (method=6)
  - wallpaper : resolução original (sem resize), RGB, WebP q=75 (method=6)
  - tokens    : resolução original, preserva transparência RGBA, WebP q=75
  - icones    : máx 670x670 (apenas PNG/JPG não-.webp), preserva RGBA se houver alpha real, WebP q=75
  - moveis    : tiles/móveis/portas (ex.: Forgotten Adventures / 2-Minute Tabletop), preserva RGBA, máx 1024px, WebP q=80

Uso:
  python qa_assets/converter_ativos_por_regra.py --preset tudo --dry-run
  python qa_assets/converter_ativos_por_regra.py --preset moveis --origem "C:/.../Data/assets/2mt"
"""

import argparse
import json
import os
from pathlib import Path
from PIL import Image


def _pasta_img_padrao() -> Path:
    local_app = os.environ.get("LOCALAPPDATA")
    if local_app:
        return Path(local_app) / "FoundryVTT" / "Data" / "modules" / "t20-extras" / "img"
    return Path.cwd() / "img"


def converter_arquivo(
    src: Path,
    *,
    quality: int = 75,
    max_side: int | None = None,
    preservar_alpha: bool = True,
    dry_run: bool = False,
    remover_original: bool = False,
    raiz_relativa: Path | None = None,
) -> dict | None:
    dst = src.with_suffix(".webp")
    orig_bytes = src.stat().st_size
    with Image.open(src) as im:
        dims_orig = im.size
        has_alpha = im.mode in ("RGBA", "LA") or ("transparency" in im.info)
        if has_alpha and preservar_alpha:
            rgba = im.convert("RGBA")
            extrema = rgba.getchannel("A").getextrema()
            out_im = rgba.convert("RGB") if extrema == (255, 255) else rgba
        else:
            out_im = im.convert("RGB")
        if max_side and max(out_im.size) > max_side:
            out_im.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
        dims_out = out_im.size
        if not dry_run:
            out_im.save(dst, format="WEBP", quality=quality, method=6)

    if dry_run:
        new_bytes = orig_bytes
    else:
        if not dst.exists() or dst.stat().st_size == 0:
            return None
        new_bytes = dst.stat().st_size
        if remover_original and dst != src:
            src.unlink()

    base = raiz_relativa or src.parent
    try:
        orig_rel = src.relative_to(base).as_posix()
        dst_rel = dst.relative_to(base).as_posix()
    except ValueError:
        orig_rel = src.as_posix()
        dst_rel = dst.as_posix()

    return {
        "origem": orig_rel,
        "destino": dst_rel,
        "orig_bytes": orig_bytes,
        "new_bytes": new_bytes,
        "dims": f"{dims_orig[0]}x{dims_orig[1]}->{dims_out[0]}x{dims_out[1]}",
    }


def _listar_nao_webp(pasta: Path) -> list[Path]:
    if not pasta.exists():
        return []
    return sorted(
        p for p in pasta.rglob("*")
        if p.is_file() and p.suffix.lower() in (".png", ".jpg", ".jpeg")
    )


def processar_grupo(
    nome: str,
    arquivos: list[Path],
    relatorio: dict,
    *,
    quality: int = 75,
    max_side: int | None = None,
    preservar_alpha: bool = True,
    dry_run: bool = False,
    remover_original: bool = False,
    raiz_relativa: Path | None = None,
) -> None:
    o_tot = 0
    n_tot = 0
    ok = 0
    erros = 0
    for arq in arquivos:
        try:
            r = converter_arquivo(
                arq,
                quality=quality,
                max_side=max_side,
                preservar_alpha=preservar_alpha,
                dry_run=dry_run,
                remover_original=remover_original,
                raiz_relativa=raiz_relativa,
            )
            if r:
                o_tot += r["orig_bytes"]
                n_tot += r["new_bytes"]
                ok += 1
                relatorio["mapa_caminhos"].append({"origem": r["origem"], "destino": r["destino"]})
        except Exception as exc:
            erros += 1
            print(f"  [ERRO] {arq.name}: {exc}")

    econ_mb = (o_tot - n_tot) / 1e6
    pct = ((n_tot - o_tot) / o_tot * 100) if o_tot else 0.0
    relatorio["grupos"][nome] = {
        "convertidos": ok,
        "erros": erros,
        "antes_mb": round(o_tot / 1e6, 2),
        "depois_mb": round(n_tot / 1e6, 2),
        "economia_mb": round(econ_mb, 2),
        "variacao_pct": round(pct, 1),
    }
    tag = "[DRY-RUN] " if dry_run else ""
    print(f"{tag}[{nome}] {ok} arqs | {o_tot/1e6:.2f} MB -> {n_tot/1e6:.2f} MB ({pct:+.1f}% | -{econ_mb:.2f} MB)")


def main() -> int:
    parser = argparse.ArgumentParser(description="Converte ativos gráficos para WebP respeitando regras por categoria.")
    parser.add_argument("--origem", type=Path, default=_pasta_img_padrao(), help="Pasta raiz de imagens (padrão: t20-extras/img)")
    parser.add_argument(
        "--preset",
        choices=["tudo", "mapas", "wallpaper", "tokens", "icones", "moveis"],
        default="tudo",
        help="Categoria de regra de conversão",
    )
    parser.add_argument("--qualidade", type=int, default=75, help="Qualidade WebP (padrão: 75)")
    parser.add_argument("--dry-run", action="store_true", help="Simula a conversão sem gravar nem remover arquivos")
    parser.add_argument("--remover-originais", action="store_true", help="Remove PNG/JPG originais após validar o WebP")
    parser.add_argument("--relatorio", type=Path, default=None, help="Opcional: grava mapa JSON de caminhos convertidos")
    args = parser.parse_args()

    raiz = args.origem
    if not raiz.exists():
        print(f"[ERRO] Pasta de origem não encontrada: {raiz}")
        return 1

    relatorio = {"grupos": {}, "mapa_caminhos": []}
    comum = dict(dry_run=args.dry_run, remover_original=args.remover_originais, raiz_relativa=raiz)

    if args.preset in ("tudo", "mapas"):
        pasta_mapas = raiz / "colecao-arton-mapas" if args.preset == "tudo" else raiz
        processar_grupo("Mapas (original RGB)", _listar_nao_webp(pasta_mapas), relatorio, quality=args.qualidade, max_side=None, preservar_alpha=False, **comum)

    if args.preset in ("tudo", "wallpaper"):
        wall = raiz / "FundoDeTela-Tormenta-Desktop.png"
        alvos = [wall] if wall.exists() else ([] if args.preset == "tudo" else _listar_nao_webp(raiz))
        if alvos:
            processar_grupo("Wallpaper (original RGB)", alvos, relatorio, quality=args.qualidade, max_side=None, preservar_alpha=False, **comum)

    if args.preset in ("tudo", "tokens"):
        pasta_tok = raiz / "Tokens" if args.preset == "tudo" else raiz
        processar_grupo("Tokens (original + alpha)", _listar_nao_webp(pasta_tok), relatorio, quality=args.qualidade, max_side=None, preservar_alpha=True, **comum)

    if args.preset in ("tudo", "icones"):
        pasta_ico = raiz / "Icones" if args.preset == "tudo" else raiz
        processar_grupo("Icones (máx 670px + alpha)", _listar_nao_webp(pasta_ico), relatorio, quality=args.qualidade, max_side=670, preservar_alpha=True, **comum)

    if args.preset == "moveis":
        q_mov = max(args.qualidade, 80)
        processar_grupo("Móveis/Tiles/Portas (máx 1024px + alpha)", _listar_nao_webp(raiz), relatorio, quality=q_mov, max_side=1024, preservar_alpha=True, **comum)

    if args.relatorio:
        args.relatorio.parent.mkdir(parents=True, exist_ok=True)
        args.relatorio.write_text(json.dumps(relatorio, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"Relatório salvo em: {args.relatorio}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
