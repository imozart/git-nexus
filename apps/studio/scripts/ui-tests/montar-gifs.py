#!/usr/bin/env python3
"""Monta os GIFs de docs/media a partir dos quadros que `tests/media.mjs` grava (<cena>-<n>.png).

    python apps/studio/scripts/ui-tests/montar-gifs.py <pasta-dos-quadros> <pasta-de-saida> [cena ...]

Sem cena, monta todas. Cada GIF é uma apresentação de poucos quadros (3 a 5), de 1,5 a 3 s cada, em loop (o `carregando` é uma animação curta). O `commit-linter.png` (usado na página do projeto e no
manifesto do Flatpak, scripts/lib/flatpak.mjs) é o quadro da mensagem aprovada. Precisa de Pillow (`pip install pillow`).
"""
import sys
from pathlib import Path

from PIL import Image

# cena -> duração (ms) de cada quadro
CENAS = {
    'commit-linter': [2200, 2200, 3000, 3000, 3000],
    'busca-git': [2600, 2400, 2800, 2600, 2800],
    'carregando': ([160] * 6 + [1800]) * 4,
    'conflito': [2600, 3200, 2600, 3200],
    'desfazer': [3000, 3000, 3000],
    'ferramentas': [2200, 2200, 2600, 2400, 2800],
    'ferramentas-detalhe': [2600, 2600, 2800, 2600],
    'geral-aparencia': [1800, 2800, 2800, 2600, 2400],
    'grupos': [2200, 2400, 2800, 2800, 2600],
    'grupos-arrastar': [2200, 2600, 2400, 2600, 2800],
    'saude-dicas': [3400, 2600, 3400],
    'saude-inicio': [2400, 3200, 3400, 3200, 3000],
    'grupos-alca': [2400, 3200, 2200, 2600, 3000, 3000, 2200, 2800, 2600, 3000, 3400],
    'grupos-ordem': [3200, 2600, 3200, 2800, 3200, 3200],
    'limpar-branches': [2600, 3600, 3400, 3400, 3000, 3400],
    'limpeza-lote': [2600, 3800, 3400, 3600],
    'selo-pr': [2600, 3800, 3000, 3000],
    'avisos-pr': [3000, 3000, 2600, 3600],
    'previsao': [3600, 3200, 3000],
    'resolvedor-padrao': [2800, 3400, 3400, 3200],
    'lockfile': [3000, 3400, 3800, 2600],
    'rerere-gestao': [3600, 3000, 2600, 3000],
    'fixup': [3600, 2600, 3000, 3600, 2600],
    'stash-recuperar': [3400, 3000, 3400, 3600],
    'worktrees': [3400, 3000, 3600, 3000],
    'bisect': [3200, 3000, 3800, 3000],
    'saude-grandes': [2000, 3400, 3400],
    'saude': [1800, 3200, 3200, 3000],
    'lote-consultar': [2600, 2600, 3400],
    'lote-publicar': [2200, 3200, 3200, 3000],
    'acoes-em-lote': [1800, 3400, 3400, 2400],
    'worktrees-cartao': [2400, 2800, 2800],
    'grupos-arquivo': [2000, 2800, 2600, 3000, 2400, 2800],
    'grupos-pesquisa': [2800, 2400, 2800, 2600, 2800],
    'mesclador': [2600, 2400, 2800, 2800, 2800],
    'paleta': [2200, 2000, 2000, 3000],
    'progresso-icone': [2600, 2200, 2400, 2600],
    'rebase': [3000, 3000, 2600, 3000],
    'stage-por-linha': [3000, 2200, 3000, 3000],
    'larguras': [2400, 2400, 2800, 2400, 2400, 2800],
}
PNG = ('commit-linter', 4)  # (cena, quadro) que vira commit-linter.png


def main() -> int:
    if len(sys.argv) < 3 or not set(sys.argv[3:]) <= set(CENAS):
        print(__doc__)
        return 2
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    so = sys.argv[3:] or list(CENAS)
    dst.mkdir(parents=True, exist_ok=True)
    for cena, tempos in CENAS.items():
        if cena not in so:
            continue
        quadros = [Image.open(src / f'{cena}-{i}.png').convert('RGB') for i in range(1, len(tempos) + 1)]
        # quadros de larguras diferentes (cena `larguras`): cada um entra à esquerda de uma tela do tamanho do maior, com fundo cinza neutro
        w, h = max(q.width for q in quadros), max(q.height for q in quadros)
        if any(q.size != (w, h) for q in quadros):
            telas = []
            for q in quadros:
                tela = Image.new('RGB', (w, h), (128, 128, 128))
                tela.paste(q, (0, 0))
                telas.append(tela)
            quadros = telas
        # paleta adaptativa por quadro: o texto fica nítido e o arquivo, pequeno
        pal = [q.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE) for q in quadros]
        pal[0].save(dst / f'{cena}.gif', save_all=True, append_images=pal[1:], duration=tempos, loop=0, optimize=True, disposal=1)
        print(f'{cena}.gif: {len(quadros)} quadros, {(dst / f"{cena}.gif").stat().st_size // 1024} KB')
    cena, n = PNG
    if cena not in so:
        return 0
    Image.open(src / f'{cena}-{n}.png').convert('RGB').save(dst / 'commit-linter.png', optimize=True)
    print('commit-linter.png ok')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
