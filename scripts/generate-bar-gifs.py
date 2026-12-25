"""Generate kawaii pixel-art progress-bar GIFs (200x24, 12-frame seamless loops)."""
import math
import random
import sys
from PIL import Image

W, H, N, DELAY = 200, 24, 12, 80
OUT = None  # set in __main__; when None, save() only records frames
RENDERED = {}


def hexc(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def new():
    return Image.new('RGB', (W, H))


def vgrad(img, top, bottom, steps=6):
    """Banded (pixel-art) vertical gradient."""
    px = img.load()
    for y in range(H):
        t = math.floor(y / H * steps) / (steps - 1)
        c = mix(top, bottom, t)
        for x in range(W):
            px[x, y] = c


def stamp(img, sprite, colors, x0, y0):
    """Draw a char-map sprite, wrapping horizontally for seamless tiling."""
    px = img.load()
    for dy, row in enumerate(sprite):
        for dx, ch in enumerate(row):
            if ch in colors:
                y = y0 + dy
                if 0 <= y < H:
                    px[(x0 + dx) % W, y] = colors[ch]


def save(name, frames):
    RENDERED[name] = frames
    if OUT is None:
        return
    write_gif(f'{OUT}/{name}.gif', frames)
    print(name)


def write_gif(path, frames):
    frames[0].save(path, save_all=True, append_images=frames[1:],
                   duration=DELAY, loop=0, optimize=True, disposal=1)


# --- sprites ---------------------------------------------------------------
HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']
HEART_HI = ['.o.....', 'o......']
PAW = ['.#.#.', '#.#.#', '.....', '.###.', '#####', '.###.']
PETAL = ['.##', '###', '##.']
SPARK_BIG = ['..#..', '..#..', '##o##', '..#..', '..#..']
SPARK_SM = ['.#.', '#o#', '.#.']
FISH = ['..###..#', '.#####.#', '#o#######', '.#####.#', '..###..#']


def nyan_rainbow():
    bands = [hexc(c) for c in ('#ff1a1a', '#ff9a00', '#ffee00', '#33ee33', '#0099ff', '#6633ff')]
    frames = []
    for f in range(N):
        img = Image.new('RGB', (W, H), hexc('#0b2a5b'))
        px = img.load()
        for x in range(W):
            # classic nyan step wave: 25px segments alternating up/down, scrolling
            seg = ((x + f * 25 // 6) // 25) % 2
            off = 1 if seg else 0
            for y in range(H):
                px[x, y] = bands[min(5, max(0, (y - off) // 4))]
        frames.append(img)
    save('nyan-rainbow', frames)


def poptart():
    crust, crust_d = hexc('#f6c88f'), hexc('#d99a5b')
    icing = hexc('#ff99cc')
    sprinkle = [hexc(c) for c in ('#ff3399', '#ffffff', '#66ccff', '#ffee55', '#cc66ff')]
    rnd = random.Random(7)
    dots = [(rnd.randrange(0, 50), rnd.randrange(6, 18), rnd.choice(sprinkle), rnd.random() < .5)
            for _ in range(9)]
    frames = []
    for f in range(N):
        img = new()
        px = img.load()
        for x in range(W):
            for y in range(H):
                if y < 3 or y > 20:
                    px[x, y] = crust_d if (x + y) % 7 == 0 else crust
                elif y in (3, 20):
                    px[x, y] = mix(crust, icing, .5)
                else:
                    px[x, y] = icing
        shift = round(f * 50 / N)
        for tile in range(0, W, 50):
            for sx, sy, c, horiz in dots:
                x = sx + tile + shift
                stamp(img, ['##'] if horiz else ['#', '#'], {'#': c}, x, sy)
        frames.append(img)
    save('poptart', frames)


def strawberry_milk():
    layers = [hexc(c) for c in ('#fff3f6', '#ffd6e3', '#ffb3cb', '#ff8fb4', '#f46f9c')]
    frames = []
    for f in range(N):
        img = new()
        px = img.load()
        ph = 2 * math.pi * f / N
        for x in range(W):
            for y in range(H):
                level = 0
                for i, base in enumerate((4, 9, 14, 19)):
                    wave = 1.6 * math.sin(2 * math.pi * x / 50 + ph + i * 1.3)
                    if y >= base + round(wave):
                        level = i + 1
                px[x, y] = layers[level]
        frames.append(img)
    save('strawberry-milk', frames)


def cotton_candy():
    a, b, c = hexc('#ffc2e2'), hexc('#c2e8ff'), hexc('#fff0fa')
    frames = []
    for f in range(N):
        img = new()
        px = img.load()
        shift = f * 20 / N
        for x in range(W):
            for y in range(H):
                d = (x + y + shift) % 20
                px[x, y] = a if d < 8 else c if d < 10 else b if d < 18 else c
        frames.append(img)
    save('cotton-candy', frames)


def sakura():
    rnd = random.Random(3)
    petals = [(rnd.randrange(0, 40), rnd.randrange(0, H), rnd.choice((hexc('#ff8fb8'), hexc('#ffc4da'))))
              for _ in range(5)]
    frames = []
    for f in range(N):
        img = new()
        vgrad(img, hexc('#e9f4ff'), hexc('#ffe1ee'))
        # petals drift right and fall a full tile height per loop
        for tile in range(0, W, 40):
            for sx, sy, col in petals:
                x = sx + tile + round(f * 40 / N)
                y = (sy + round(f * H / N)) % H - 1
                stamp(img, PETAL, {'#': col}, x, y)
                stamp(img, PETAL, {'#': col}, x, y - H)
        frames.append(img)
    save('sakura', frames)


def hearts():
    pal = {'#': hexc('#ff5c9a'), 'o': hexc('#ffffff')}
    pal2 = {'#': hexc('#ff9cc2'), 'o': hexc('#ffffff')}
    frames = []
    for f in range(N):
        img = new()
        vgrad(img, hexc('#ffe3ef'), hexc('#ffc7dd'))
        for i, tile in enumerate(range(0, W, 25)):
            bob = round(2 * math.sin(2 * math.pi * f / N + i * math.pi / 2))
            p = pal if i % 2 == 0 else pal2
            x = tile + round(f * 25 / N)
            stamp(img, HEART, p, x, 9 + bob)
            stamp(img, HEART_HI, p, x + 1, 10 + bob)
        frames.append(img)
    save('hearts', frames)


def paw_prints():
    frames = []
    pal = {'#': hexc('#ffffff')}
    for f in range(N):
        img = new()
        vgrad(img, hexc('#ffb6d0'), hexc('#ff8fb8'))
        for i, tile in enumerate(range(0, W, 20)):
            x = tile + round(f * 40 / N)
            # alternating left/right steps, like a kitty walking
            stamp(img, PAW, pal, x, 3 if i % 2 == 0 else 14)
        frames.append(img)
    save('paw-prints', frames)


def sparkle_dream():
    rnd = random.Random(11)
    stars = [(rnd.randrange(0, 50), rnd.randrange(0, H - 4), rnd.randrange(N), rnd.random() < .35)
             for _ in range(7)]
    frames = []
    for f in range(N):
        img = new()
        vgrad(img, hexc('#3b1f6e'), hexc('#c86fc9'), steps=8)
        shift = round(f * 50 / N)
        for tile in range(0, W, 50):
            for sx, sy, phase, big in stars:
                tw = (f + phase) % N
                if tw < 4:
                    sprite = SPARK_BIG if big and tw in (1, 2) else SPARK_SM
                    col = {'#': hexc('#ffe9ff'), 'o': hexc('#ffffff')}
                    stamp(img, sprite, col, sx + tile - shift, sy)
                else:
                    stamp(img, ['#'], {'#': hexc('#f3c6ff')}, sx + tile - shift + 1, sy + 1)
        frames.append(img)
    save('sparkle-dream', frames)


def fishy():
    frames = []
    cols = [hexc('#ffb347'), hexc('#ff7aa8'), hexc('#7fd4ff')]
    for f in range(N):
        img = new()
        vgrad(img, hexc('#bfeaff'), hexc('#3d8fd6'), steps=6)
        px = img.load()
        for x in range(W):  # little wave crest on top
            if (x + f * 5 // 3) % 20 < 10:
                px[x, 0] = hexc('#ffffff')
        for i, tile in enumerate(range(0, W, 40)):
            bob = round(1.5 * math.sin(2 * math.pi * f / N + i))
            x = tile + 40 - round(f * 40 / N)
            stamp(img, FISH, {'#': cols[i % 3], 'o': hexc('#222244')}, x, 8 + bob + (i % 2) * 4 - 2)
        frames.append(img)
    save('fishy', frames)


ALL = (nyan_rainbow, poptart, strawberry_milk, cotton_candy, sakura, hearts, paw_prints,
       sparkle_dream, fishy)

if __name__ == '__main__':
    OUT = sys.argv[1]
    for fn in ALL:
        fn()
