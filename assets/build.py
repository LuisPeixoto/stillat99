#!/usr/bin/env python3
"""Builds every image in assets/ from one grid, so the identity cannot drift.

    python3 assets/build.py --font /path/to/MartianMono[wdth,wght].ttf [--png]
    python3 assets/build.py --font /path/to/MartianMono[wdth,wght].ttf --site   # the website's assets

Needs `pip install fonttools` (and `brotli` for --site) and, for --png or --site, Google Chrome. All text is turned into outlines, so
the images look the same on every machine. The typeface is Martian Mono (SIL OFL 1.1), from
https://github.com/google/fonts/tree/main/ofl/martianmono and is not stored in this repository.
The sha256 of the file the images were built from is printed at the end.

The idea, in one line: the grid has 100 cells and the last one is missing.
"""
import argparse
import hashlib
import io
import json
import os
import subprocess
import sys

from fontTools import subset
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

OUT = os.path.dirname(os.path.abspath(__file__))

# Colour. Amber is the bar while it works, green exists only at 100, red only for a failure.
AMBER = "#F2A93B"
INK = "#1A1208"
GREEN = "#3FB950"
RED = "#F85149"
PAPER = "#F3E9D6"  # text on a dark page
DARK = "#14100A"   # the hole, where a picture cannot be transparent

# Type. Three cuts of one family: wide and heavy to announce, narrow to label, middle to read.
DISPLAY = (800, 112.5)
LABEL = (700, 75)
BODY = (600, 100)


class Type:
    """Martian Mono, instanced once per cut, drawn as outlines."""

    def __init__(self, path):
        self.path = path
        self.cuts = {}

    def cut(self, spec):
        if spec not in self.cuts:
            font = instancer.instantiateVariableFont(
                TTFont(self.path), {"wght": spec[0], "wdth": spec[1]}, inplace=False
            )
            self.cuts[spec] = (font, font.getGlyphSet(), font.getBestCmap())
        return self.cuts[spec]

    def width(self, spec, text, size, tracking=0.0):
        font, glyphs, cmap = self.cut(spec)
        return sum(glyphs[cmap[ord(c)]].width * size / 1000 + tracking * size for c in text) - tracking * size

    def draw(self, spec, text, x, y, size, anchor="start", tracking=0.0):
        """Path data for `text`, baseline at y."""
        _, glyphs, cmap = self.cut(spec)
        total = self.width(spec, text, size, tracking)
        x -= {"start": 0, "middle": total / 2, "end": total}[anchor]
        scale = size / 1000
        pen = SVGPathPen(glyphs, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
        for char in text:
            glyph = glyphs[cmap[ord(char)]]
            glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, x, y)))
            x += glyph.width * scale + tracking * size
        return pen.getCommands()

    def uses(self, defs, spec, text, x, y, size, anchor="start", tracking=0.0):
        """Like draw, but each distinct glyph is defined once in `defs` and placed with <use>."""
        _, glyphs, cmap = self.cut(spec)
        total = self.width(spec, text, size, tracking)
        x -= {"start": 0, "middle": total / 2, "end": total}[anchor]
        scale = size / 1000
        out = []
        for char in text:
            glyph = glyphs[cmap[ord(char)]]
            key = (spec, char, round(size, 2))
            if key not in defs:
                pen = SVGPathPen(glyphs, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
                glyph.draw(TransformPen(pen, (scale, 0, 0, -scale, 0, 0)))
                defs[key] = ("g%d" % len(defs), pen.getCommands())
            if defs[key][1]:
                out.append('<use href="#%s" x="%s" y="%s"/>' % (defs[key][0], fmt(x), fmt(y)))
            x += glyph.width * scale + tracking * size
        return "".join(out)

    def fit(self, spec, text, size, limit, tracking=0.0):
        """The size that keeps `text` inside `limit` pixels, never larger than `size`."""
        return min(size, limit / self.width(spec, text, 1, tracking))

    def cap(self, spec, size):
        """Height of a digit, for aligning things to the type."""
        _, glyphs, cmap = self.cut(spec)
        bounds = BoundsPen(glyphs)
        glyphs[cmap[ord("9")]].draw(bounds)
        return bounds.bounds[3] * size / 1000


def fmt(value):
    return ("%.2f" % value).rstrip("0").rstrip(".")


def svg(width, height, title, body, style="", lang="en"):
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d" '
        'role="img" aria-label="%s">\n<title>%s</title>\n%s%s</svg>\n'
        % (width, height, width, height, title, title, ("<style>%s</style>\n" % style) if style else "", body)
    )


PULSE = (
    ".pulse{animation:pulse 1.4s ease-in-out infinite}@keyframes pulse{50%{opacity:.2}}"
    "@media (prefers-reduced-motion:reduce){.pulse{animation:none}}"
)


def field(cols, rows, cw, ch, fill, hole=True, line_opacity=0.1, line_color=INK):
    """A cols x rows field of cells with hairlines between them. The last cell, bottom right, is a hole."""
    w, h = cols * cw, rows * ch
    d = "M0 0H%d V%d H0Z" % (w, h)
    if hole:
        d += "M%d %dH%d V%d H%dZ" % (w - cw, h - ch, w, h, w - cw)
    parts = ['<path fill="%s" fill-rule="evenodd" d="%s"/>' % (fill, d)]
    lines = []
    for k in range(1, cols):
        x = k * cw
        lines.append("M%d 0V%d" % (x, h - ch if (hole and k == cols - 1) else h))
    for k in range(1, rows):
        y = k * ch
        lines.append("M0 %dH%d" % (y, w - cw if (hole and k == rows - 1) else w))
    parts.append(
        '<path d="%s" stroke="%s" stroke-opacity="%s" stroke-width="2" fill="none" shape-rendering="crispEdges"/>'
        % ("".join(lines), line_color, line_opacity)
    )
    return "\n".join(parts) + "\n"


def hollow(x, y, w, h, color=AMBER, pulse=True, inset=6, stroke=4):
    """The empty cell: a dashed outline, the way the terminal bar draws the last cell."""
    return (
        '<rect%s x="%s" y="%s" width="%s" height="%s" rx="0" fill="none" stroke="%s" stroke-width="%d" '
        'stroke-dasharray="12 9"/>\n'
        % (' class="pulse"' if pulse else "", fmt(x + inset), fmt(y + inset), fmt(w - 2 * inset), fmt(h - 2 * inset), color, stroke)
    )


def hero(t, lang, ch=112, for_png=False):
    """Banner, 1280x560 = 20 x 5 cells of 64 x 112. The hundredth cell is a hole.

    `ch` is the row height: 112 for the banner, 128 for the 1280x640 social card, where the hole is painted."""
    text = {
        "en": ("A CLAUDE CODE PLUGIN", "99% is", "not done.", ["The percentage comes", "from evidence, not", "from the model."],
               "approved plan · tests first · parallel agents · verifier"),
        "pt-BR": ("UM PLUGIN DO CLAUDE CODE", "99% ainda", "não é pronto.", ["A porcentagem vem", "de evidência, não", "do modelo."],
                  "plano · testes antes · agentes paralelos · verificador"),
    }[lang]
    cw, cols, rows = 64, 20, 5
    k = ch / 112.0
    w, h = cols * cw, rows * ch
    body = field(cols, rows, cw, ch, AMBER, hole=not for_png)
    if for_png:
        body += '<rect x="%d" y="%d" width="%d" height="%d" fill="%s"/>\n' % (w - cw, h - ch, cw, ch, DARK)
    paths = []

    # Top row: the signature. The word, then the empty cell, which is also a cursor waiting.
    sig = 44
    word = "stillat99"
    base = 71 * k
    paths.append(t.draw(DISPLAY, word, 64, base, sig))
    after = 64 + t.width(DISPLAY, word, sig) + 14
    cap = t.cap(DISPLAY, sig)
    body += hollow(after, base - cap, 0.75 * cap + 4, cap, color=INK, pulse=False, inset=0, stroke=3).replace("12 9", "6 5")
    paths.append(t.draw(LABEL, text[0], 1216, base, 32, "end", 0.06))

    # The number. Three rows tall, baseline on the fourth line of the grid.
    giant = 3 * ch / (820 / 1000)
    paths.append(t.draw(DISPLAY, "99", 52, 4 * ch, giant, tracking=-0.02))

    # The claim, in the right-hand column, aligned to the grid.
    x = 13 * cw
    column = 1216 - x
    size = min(t.fit(DISPLAY, text[1], 58, column), t.fit(DISPLAY, text[2], 58, column))
    paths.append(t.draw(DISPLAY, text[1], x, 1 * ch + 74 * k, size))
    paths.append(t.draw(DISPLAY, text[2], x, 1 * ch + 74 * k + 70, size))
    small = min(t.fit(LABEL, line, 32, column) for line in text[3])
    for i, line in enumerate(text[3]):
        paths.append(t.draw(LABEL, line, x, 3 * ch + 20 * k + i * 42, small))

    # The four proofs, along the bottom row, clear of the hole.
    along = t.fit(LABEL, text[4], 32, (w - 2 * cw) - 64 - 24, 0.02)
    paths.append(t.draw(LABEL, text[4], 64, 4 * ch + 70 * k, along, tracking=0.02))
    body += '<path fill="%s" d="%s"/>\n' % (INK, "".join(paths))
    body += hollow(w - cw, h - ch, cw, ch)
    title = {
        "en": "stillat99: 99% is not done. A completion percentage that comes from evidence, not from the model.",
        "pt-BR": "stillat99: 99% ainda não é pronto. Uma porcentagem de conclusão que vem de evidência, não do modelo.",
    }[lang]

    return svg(w, h, title, body, PULSE)


def theme_ink(theme):
    return INK if theme == "light" else PAPER


def cells_path(x0, y, count, cell, height, gap=2.0):
    """`count` equal cells in a row, as one path."""
    return "".join("M%s %sh%sv%sh-%sz" % (fmt(x0 + i * cell), fmt(y), fmt(cell - gap), fmt(height), fmt(cell - gap)) for i in range(count))


def number(t, lang, theme):
    """The scale, to scale: 100 cells. Above, the run that has proof; below, the one that lacks it."""
    ink = theme_ink(theme)
    words = {
        "en": dict(proof="WITH PROOF", lack="ONE THING UNPROVEN", seg=["plan", "you", "steps", "checks", "verify"], note="stops at 99",
                   title="The number, to scale: 100 cells. With proof it passes 10, 20, 70 and 85 and reaches 100. With one thing unproven the last cell stays empty and it stops at 99."),
        "pt-BR": dict(proof="COM PROVA", lack="UMA COISA SEM PROVA", seg=["plano", "você", "passos", "checks", "revisão"], note="para em 99",
                      title="O número, em escala: 100 células. Com prova ele passa por 10, 20, 70 e 85 e chega a 100. Com uma coisa sem prova a última célula fica vazia e ele para em 99."),
    }[lang]
    x0, span, cell = 64, 1152, 11.52

    def at(p):
        return x0 + span * p / 100.0

    body = ""
    paths = []
    faint = '<path d="%s" stroke="%s" stroke-opacity="0.55" stroke-width="2" fill="none"/>\n'

    # With proof.
    paths.append(t.draw(LABEL, words["proof"], x0, 44, 32, tracking=0.08))
    marks = [(10, "10"), (20, "20"), (70, "70"), (85, "85")]
    ticks = ""
    for p, label in marks:
        paths.append(t.draw(LABEL, label, at(p), 98, 32, "middle"))
        ticks += "M%s 108V112" % fmt(at(p))
    body += '<path d="%s" stroke="%s" stroke-opacity="0.55" stroke-width="2" fill="none"/>\n' % (ticks, ink)
    body += '<path fill="%s" d="%s"/>\n' % (AMBER, cells_path(x0, 112, 99, cell, 72))
    body += '<path fill="%s" d="%s"/>\n' % (GREEN, cells_path(at(99), 112, 1, cell, 72))
    body += '<path fill="%s" d="%s"/>\n' % (GREEN, t.draw(LABEL, "100", 1216, 98, 32, "end"))
    edges = [0, 10, 20, 70, 85, 100]
    spans = ""
    for a, b in zip(edges, edges[1:]):
        spans += "M%s 202H%s" % (fmt(at(a) + 4), fmt(at(b) - 6))
    body += faint % (spans, ink)
    for (a, b), word in zip(zip(edges, edges[1:]), words["seg"]):
        paths.append(t.draw(LABEL, word, (at(a) + at(b)) / 2, 242, 32, "middle"))

    # Without it.
    paths.append(t.draw(LABEL, words["lack"], x0, 330, 32, tracking=0.08))
    ticks = ""
    for p in (84,):
        paths.append(t.draw(LABEL, str(p), at(p), 384, 32, "middle"))
        ticks += "M%s 394V398" % fmt(at(p))
    paths.append(t.draw(LABEL, "99", at(99) - 12, 384, 32, "end"))
    body += '<path d="%s" stroke="%s" stroke-opacity="0.55" stroke-width="2" fill="none"/>\n' % (ticks, ink)
    body += '<path fill="%s" d="%s"/>\n' % (AMBER, cells_path(x0, 398, 99, cell, 72))
    body += hollow(at(99) - 1, 398, cell, 72, pulse=True, inset=0, stroke=2).replace("12 9", "5 4")
    body += '<path d="M%s 478V508" stroke="%s" stroke-width="2" fill="none"/>\n' % (fmt(at(99) + cell / 2 - 1), AMBER)
    paths.append(t.draw(LABEL, words["note"], at(99) - 14, 534, 32, "end"))

    body += '<path fill="%s" d="%s"/>\n' % (ink, "".join(paths))

    return svg(1280, 560, words["title"], body, PULSE)


def closing(t, lang):
    """The last page. Green, because this is the only place the number is full."""
    text = {"en": "earned, not typed.", "pt-BR": "conquistado, não digitado."}[lang]
    cols, rows, cw, ch = 25, 4, 51.2, 64
    w, h = int(cols * cw), rows * ch
    body = field(cols, rows, cw, ch, GREEN, hole=False, line_opacity=0.14)
    giant = 2 * ch / 0.82
    paths = [t.draw(DISPLAY, "100", 40, 3 * ch + 0, giant, tracking=-0.02)]
    x = 9 * cw
    size = t.fit(DISPLAY, text, 50, 1280 - 40 - x)
    paths.append(t.draw(DISPLAY, text, x, 2 * ch + 4, size))
    paths.append(t.draw(LABEL, "github.com/LuisPeixoto/stillat99 · MIT", x, 3 * ch + 4, 32, tracking=0.03))
    body += '<path fill="%s" d="%s"/>\n' % (INK, "".join(paths))

    return svg(w, h, "stillat99: " + text, body)


def icon(t):
    """1024 square, 10 x 10 cells, the hundredth a hole."""
    cell = 102.4
    body = field(10, 10, cell, cell, AMBER, hole=True, line_opacity=0.1)
    body += '<path fill="%s" d="%s"/>\n' % (INK, t.draw(DISPLAY, "99", 512, 7 * cell, 600, "middle", -0.02))

    return svg(1024, 1024, "stillat99", body)


def clock(seconds):
    return "%d:%02d" % (int(seconds) // 60, int(seconds) % 60)


def run(t, lang):
    """The bar of one recorded session, state by state. Real numbers, real words, real elapsed time."""
    with open(os.path.join(OUT, "run.json")) as handle:
        data = json.load(handle)
    states = data["states"]
    words = {
        "en": ("A REAL RUN, REPLAYED FASTER", "elapsed", "A recorded stillat99 run: the bar through every state it went through, ending at %d%%."),
        "pt-BR": ("UMA EXECUÇÃO REAL, MAIS RÁPIDA", "decorrido", "Uma execução gravada do stillat99: a barra em cada estado por que passou, terminando em %d%%."),
    }[lang]
    step, hold = 1.5, 4.5
    loop = step * (len(states) - 1) + hold
    css = [PULSE, ".s{opacity:0}.last{opacity:1}"]
    defs = {}
    body = '<rect width="1280" height="480" fill="%s"/>\n' % DARK
    body += '<g fill="%s">%s</g>\n' % (PAPER, t.uses(defs, LABEL, words[0], 64, 54, 32, tracking=0.08))
    cell, gap, y = 108, 8, 96
    for i, state in enumerate(states):
        percent = state["percent"]
        tone = RED if state.get("tone") == "red" else GREEN if percent == 100 else AMBER
        full = 10 if percent == 100 else percent // 10
        last = i == len(states) - 1
        group = ""
        for c in range(10):
            x = 64 + c * (cell + gap)
            if c < full:
                group += '<rect x="%d" y="%d" width="%d" height="96" fill="%s"/>' % (x, y, cell, tone)
            elif c == 9:
                group += '<rect x="%d" y="%d" width="%d" height="92" fill="none" stroke="%s" stroke-width="4" stroke-dasharray="12 9"%s/>' % (
                    x + 2, y + 2, cell - 4, AMBER, ' class="pulse"' if last else "")
            else:
                group += '<rect x="%d" y="%d" width="%d" height="96" fill="%s" fill-opacity="0.16"/>' % (x, y, cell, AMBER)
        glyphs = t.uses(defs, DISPLAY, "%d%%" % percent, 60, 376, 168, tracking=-0.03)
        glyphs += t.uses(defs, LABEL, state["status"], 640, 304, t.fit(LABEL, state["status"], 46, 1216 - 640))
        detail = ("items %s · " % state["items"] if state["items"] else "") + "%s %s" % (words[1], clock(state["t"]))
        glyphs += t.uses(defs, LABEL, detail, 640, 352, 32, tracking=0.02)
        running = "   ".join(state["agents"]) if state["agents"] else state.get("note", "")
        if running:
            glyphs += t.uses(defs, LABEL, running, 64, 440, t.fit(LABEL, running, 32, 1152, 0.02), tracking=0.02)
        group += '<g fill="%s">%s</g>' % (PAPER, glyphs)
        first = i == 0
        start = 0 if first else (i * step) / loop * 100
        end = 100 if last else ((i + 1) * step) / loop * 100
        css.append(".k%d{animation:k%d %.2fs steps(1,end) infinite}@keyframes k%d{%s%s%s}" % (
            i, i, loop, i, "0%{opacity:" + ("1" if first else "0") + "}", "" if first else "%.2f%%{opacity:1}" % start, "" if last else "%.2f%%{opacity:0}" % end))
        body += '<g class="s%s k%d">%s</g>\n' % (" last" if last else "", i, group)
    css.append("@media (prefers-reduced-motion:reduce){.s{animation:none}.s{opacity:0}.last{opacity:1}}")

    shapes = "".join('<path id="%s" d="%s"/>' % (name, d) for name, d in defs.values())
    body = "<defs>%s</defs>\n" % shapes + body

    return svg(1280, 480, words[2] % states[-1]["percent"], body, "".join(css))


SITE = os.path.join(os.path.dirname(OUT), "site")
# What the website may type: ASCII, Portuguese accents and the few signs it uses. --check holds the pages to this.
SITE_CHARS = "".join(chr(c) for c in range(32, 127)) + "áàâãéêíóôõúüçÁÀÂÃÉÊÍÓÔÕÚÜÇ·…–—→←↑↓’‘“”×©•"


def nine(t):
    """The giant 99 cropped to its ink, so the page can sit it exactly on a line of the grid."""
    _, glyphs, cmap = t.cut(DISPLAY)
    bounds = BoundsPen(glyphs)
    x, size, tracking = 0.0, 1000, -0.02
    for char in "99":
        glyph = glyphs[cmap[ord(char)]]
        glyph.draw(TransformPen(bounds, (1, 0, 0, -1, x, 0)))
        x += glyph.width + tracking * size
    left, top, right, bottom = bounds.bounds
    d = t.draw(DISPLAY, "99", 0, 0, size, tracking=tracking)
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s %s %s %s"><path fill="%s" d="%s"/></svg>\n' % (
        fmt(left), fmt(top), fmt(right - left), fmt(bottom - top), INK, d)


def square_png(t, path, size):
    source = path + ".svg"
    with open(source, "w") as handle:
        handle.write(icon(t).replace('width="1024" height="1024"', 'width="%d" height="%d"' % (size, size), 1))
    shoot(source, path, size, size)
    os.remove(source)


def site(t):
    """Everything the website takes from the identity: its type, the 99, the icons and the sharing cards."""
    fonts = os.path.join(SITE, "assets", "fonts")
    static = os.path.join(SITE, "static")
    os.makedirs(fonts, exist_ok=True)
    os.makedirs(static, exist_ok=True)

    narrowed = io.BytesIO()
    instancer.instantiateVariableFont(TTFont(t.path), {"wght": (300, 800), "wdth": (75, 112.5)}).save(narrowed)
    narrowed.seek(0)
    font = TTFont(narrowed, lazy=False)  # subsetting a lazily loaded instance fails on its alternates
    options = subset.Options()
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=SITE_CHARS)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(os.path.join(fonts, "martian.woff2"))
    with open(os.path.join(fonts, "chars.txt"), "w") as handle:
        handle.write(SITE_CHARS + "\n")

    for name, content in (("assets/nine.svg", nine(t)), ("static/favicon.svg", icon(t))):
        with open(os.path.join(SITE, name), "w") as handle:
            handle.write(content)
    for name, size in (("favicon-32.png", 32), ("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512)):
        square_png(t, os.path.join(static, name), size)
    for lang, short in (("en", "en"), ("pt-BR", "pt")):
        source = os.path.join(static, "og-%s.svg" % short)
        with open(source, "w") as handle:
            handle.write(hero(t, lang, ch=128, for_png=True))
        shoot(source, os.path.join(static, "og-%s.png" % short), 1280, 640)
        os.remove(source)
    print("wrote the website's assets")


def write(name, content):
    path = os.path.join(OUT, name)
    with open(path, "w") as handle:
        handle.write(content)
    print("wrote", name, "%.1f kB" % (len(content) / 1000))


CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def shoot(source, target, width, height):
    """Renders an SVG file to a PNG with headless Chrome, keeping transparency."""
    subprocess.run(
        [CHROME, "--headless=new", "--hide-scrollbars", "--default-background-color=00000000",
         "--window-size=%d,%d" % (width, height), "--screenshot=" + target, "file://" + source],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


def png(name, width, height):
    shoot(os.path.join(OUT, name + ".svg"), os.path.join(OUT, name + ".png"), width, height)
    print("wrote", name + ".png")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--font", required=True)
    parser.add_argument("--png", action="store_true")
    parser.add_argument("--site", action="store_true")
    args = parser.parse_args()
    t = Type(args.font)
    if args.site:
        site(t)
        return

    for lang, suffix in (("en", ""), ("pt-BR", ".pt-BR")):
        write("hero%s.svg" % suffix, hero(t, lang))
        write("closing%s.svg" % suffix, closing(t, lang))
        if os.path.exists(os.path.join(OUT, "run.json")):
            write("run%s.svg" % suffix, run(t, lang))
        for theme in ("light", "dark"):
            write("number-%s%s.svg" % (theme, suffix), number(t, lang, theme))
    if args.png:
        write("icon.svg", icon(t))
        write("social.svg", hero(t, "en", ch=128, for_png=True))
        png("icon", 1024, 1024)
        png("social", 1280, 640)
        # The sources of the two pictures are not part of the page; only the PNGs are used.
        os.remove(os.path.join(OUT, "social.svg"))
        os.remove(os.path.join(OUT, "icon.svg"))

    with open(args.font, "rb") as handle:
        print("font sha256", hashlib.sha256(handle.read()).hexdigest())


if __name__ == "__main__":
    sys.exit(main())
