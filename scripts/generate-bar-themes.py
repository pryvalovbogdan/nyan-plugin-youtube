"""Generate themed played/loaded progress-bar GIF pairs.

Played = the bar behind the cat; loaded = a contrasting companion design in the
same theme (e.g. rainbow over Nyan space, strawberry milk over chocolate milk).

Usage: python3 scripts/generate-bar-themes.py <out_dir> [--flat]
Writes <out_dir>/<theme>/played.gif and loaded.gif, or with --flat
<out_dir>/bar-<theme>-<kind>.gif (the layout the extension ships in assets/,
see src/js/utils/barThemes.js). Requires Pillow.
"""
import importlib.util
import math
import os
import random
import sys

from PIL import Image

_spec = importlib.util.spec_from_file_location(
    'bars', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'generate-bar-gifs.py'))
bars = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bars)

W, H, N = bars.W, bars.H, bars.N
hexc, mix, stamp, vgrad = bars.hexc, bars.mix, bars.stamp, bars.vgrad


def render(fn, name):
    fn()
    return bars.RENDERED[name]


def scatter(seed, count, tile, ymax=H):
    rnd = random.Random(seed)
    return [(rnd.randrange(0, tile), rnd.randrange(0, ymax), rnd.randrange(N), rnd.random())
            for _ in range(count)]


def scroll(f, tile, direction=1):
    return direction * round(f * tile / N)


def starfield_loaded():
    """Deep night sky with faint twinkling dots — the calm partner of sparkle-dream."""
    stars = scatter(5, 6, 50, H - 1)
    frames = []
    for f in range(N):
        img = Image.new('RGB', (W, H))
        vgrad(img, hexc('#120a2e'), hexc('#2e1c5c'), steps=6)
        for tile in range(0, W, 50):
            for sx, sy, ph, _ in stars:
                on = (f + ph) % N < 6
                stamp(img, ['#'], {'#': hexc('#b9a6ff' if on else '#5a4a96')},
                      sx + tile - scroll(f, 50), sy)
        frames.append(img)
    return frames


def nyan_space_loaded():
    """Nyan's navy space with twinkling plus-stars, behind the rainbow."""
    stars = scatter(21, 3, 40, H - 3)
    frames = []
    for f in range(N):
        img = Image.new('RGB', (W, H), hexc('#0b2a5b'))
        for tile in range(0, W, 40):
            for sx, sy, ph, _ in stars:
                t = (f + ph) % N
                x = sx + tile - scroll(f, 40)
                if t < 3:
                    stamp(img, ['.#.', '#o#', '.#.'], {'#': hexc('#ffffff'), 'o': hexc('#ffffff')}, x, sy)
                else:
                    stamp(img, ['#'], {'#': hexc('#8fb3ff')}, x + 1, sy + 1)
        frames.append(img)
    return frames


def candy_dots_loaded():
    """Lilac base with pastel candy buttons."""
    cols = [hexc(c) for c in ('#7fe0c4', '#ffe27a', '#ff9ccf', '#9cc9ff')]
    dot = ['.##.', '####', '####', '.##.']
    frames = []
    for f in range(N):
        img = new_img('#9b7fd1')
        for i, tile in enumerate(range(0, W, 12)):
            y = 4 if i % 2 == 0 else 15
            stamp(img, dot, {'#': cols[i % 4]}, tile + scroll(f, 24), y)
            stamp(img, ['#'], {'#': hexc('#ffffff')}, tile + scroll(f, 24) + 1, y + 1)
        frames.append(img)
    return frames


def crust_loaded():
    """Golden toasted pastry with darker crumb dots."""
    crumbs = scatter(9, 10, 40)
    frames = []
    for f in range(N):
        img = Image.new('RGB', (W, H))
        vgrad(img, hexc('#e0a25c'), hexc('#b8733a'), steps=4)
        for tile in range(0, W, 40):
            for sx, sy, _, r in crumbs:
                c = hexc('#8a4f22') if r < .6 else hexc('#f6c88f')
                stamp(img, ['##'] if r < .3 else ['#'], {'#': c}, sx + tile + scroll(f, 40), sy)
        frames.append(img)
    return frames


def choco_milk_loaded():
    """Chocolate milk waves — same layered style as strawberry milk."""
    layers = [hexc(c) for c in ('#e8c9a8', '#c99668', '#a8703f', '#83502a', '#5e3519')]
    frames = []
    for f in range(N):
        img = Image.new('RGB', (W, H))
        px = img.load()
        ph = 2 * math.pi * f / N
        for x in range(W):
            for y in range(H):
                level = 0
                for i, base in enumerate((4, 9, 14, 19)):
                    if y >= base + round(1.6 * math.sin(2 * math.pi * x / 50 - ph + i * 1.3)):
                        level = i + 1
                px[x, y] = layers[level]
        frames.append(img)
    return frames


def sakura_night_loaded():
    """Plum dusk with pale petals drifting the other way."""
    petals = scatter(13, 5, 40)
    frames = []
    for f in range(N):
        img = Image.new('RGB', (W, H))
        vgrad(img, hexc('#5b2350'), hexc('#8e3a6e'), steps=5)
        for tile in range(0, W, 40):
            for sx, sy, _, r in petals:
                col = hexc('#ffd6e7') if r < .5 else hexc('#ff9ec4')
                x = sx + tile - scroll(f, 40)
                y = (sy + round(f * H / N)) % H - 1
                for yy in (y, y - H):
                    stamp(img, bars.PETAL, {'#': col}, x, yy)
        frames.append(img)
    return frames


def heart_outline_loaded():
    """Raspberry base with small outlined hearts."""
    small = ['.#.#.', '#####', '.###.', '..#..']
    frames = []
    for f in range(N):
        img = Image.new('RGB', (W, H))
        vgrad(img, hexc('#a3245a'), hexc('#7a1743'), steps=4)
        for i, tile in enumerate(range(0, W, 20)):
            bob = round(1.5 * math.sin(2 * math.pi * f / N + i * math.pi / 2))
            stamp(img, small, {'#': hexc('#ff7fb0' if i % 2 else '#ffc2d9')},
                  tile - scroll(f, 20), 10 + bob)
        frames.append(img)
    return frames


def paws_inverse_loaded():
    """Cream base with pink paw prints — the inverse of the played bar."""
    frames = []
    for f in range(N):
        img = Image.new('RGB', (W, H))
        vgrad(img, hexc('#fff6ea'), hexc('#f3e3d0'), steps=4)
        for i, tile in enumerate(range(0, W, 20)):
            stamp(img, bars.PAW, {'#': hexc('#f47aa6')}, tile + scroll(f, 40), 14 if i % 2 == 0 else 3)
        frames.append(img)
    return frames


def deep_sea_loaded():
    """Deep navy sea with bubbles rising."""
    bubbles = scatter(17, 4, 40)
    frames = []
    for f in range(N):
        img = Image.new('RGB', (W, H))
        vgrad(img, hexc('#14406e'), hexc('#071a33'), steps=6)
        for tile in range(0, W, 40):
            for sx, sy, _, r in bubbles:
                y = (sy - round(f * H / N)) % H
                spr = ['.#.', '#.#', '.#.'] if r < .5 else ['#']
                for yy in (y, y + H):
                    stamp(img, spr, {'#': hexc('#9fd8ff')}, sx + tile, yy)
        frames.append(img)
    return frames


def new_img(color):
    return Image.new('RGB', (W, H), hexc(color))


THEMES = {
    'stars': lambda: (render(bars.sparkle_dream, 'sparkle-dream'), starfield_loaded()),
    'rainbow': lambda: (render(bars.nyan_rainbow, 'nyan-rainbow'), nyan_space_loaded()),
    'candy': lambda: (render(bars.cotton_candy, 'cotton-candy'), candy_dots_loaded()),
    'pastry': lambda: (render(bars.poptart, 'poptart'), crust_loaded()),
    'milkshake': lambda: (render(bars.strawberry_milk, 'strawberry-milk'), choco_milk_loaded()),
    'sakura': lambda: (render(bars.sakura, 'sakura'), sakura_night_loaded()),
    'hearts': lambda: (render(bars.hearts, 'hearts'), heart_outline_loaded()),
    'paws': lambda: (render(bars.paw_prints, 'paw-prints'), paws_inverse_loaded()),
    'ocean': lambda: (render(bars.fishy, 'fishy'), deep_sea_loaded()),
}

if __name__ == '__main__':
    out = sys.argv[1]
    flat = '--flat' in sys.argv
    for theme, build in THEMES.items():
        for kind, frames in zip(('played', 'loaded'), build()):
            if flat:
                bars.write_gif(f'{out}/bar-{theme}-{kind}.gif', frames)
            else:
                os.makedirs(f'{out}/{theme}', exist_ok=True)
                bars.write_gif(f'{out}/{theme}/{kind}.gif', frames)
        print(theme)
