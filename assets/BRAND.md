# The stillat99 identity

One idea: **the grid has 100 cells, and the last one is missing.**

The product refuses to say 100% until there is proof. The identity draws that refusal. Every picture
is made of the same grid, and the page you are reading ends where it began: the banner opens at 99
with a hole where the hundredth cell should be, the closing strip is the only place it is full.

## The grid

| Piece | Size | Cells | Cell |
|---|---|---|---|
| Banner `hero.svg` | 1280 × 560 | 20 × 5 | 64 × 112 |
| Social card `social.png` | 1280 × 640 | 20 × 5 | 64 × 128 |
| Icon `icon.png` | 1024 × 1024 | 10 × 10 | 102.4 |
| Closing `closing.svg` | 1280 × 256 | 25 × 4 | 51.2 × 64 |
| Scale `number-*.svg` | 1152 wide | 100 in a row | 11.52 |

Type sits on the lines of the grid, not between them. The missing cell is always the last one, bottom
right. In the banner it is a real hole: the page behind the image shows through, light or dark. Where an
image cannot be transparent (the social card), it is painted dark and outlined, the way the terminal
bar draws its last cell.

## Colour

Four colours, each with one meaning. They are the colours of the bar the plugin draws above your prompt.

| | Hex | Means |
|---|---|---|
| Amber | `#F2A93B` | working, or stopped short of proof |
| Ink | `#1A1208` | text on amber; a warm black, never pure |
| Green | `#3FB950` | 100%. Used nowhere else |
| Red | `#F85149` | a check failed, or the task is blocked |

On a dark page, text is `#F3E9D6`. There are no gradients, shadows, glows or rounded corners.

## Type

Martian Mono (SIL OFL 1.1), one family in three cuts, all turned into outlines so the pictures look the
same everywhere.

| Cut | Weight · width | For |
|---|---|---|
| Display | 800 · 112.5 | the number, the name, the claim |
| Label | 700 · 75 | labels, scales, anything narrow |
| Body | 600 · 100 | reserved |

The typeface is not stored here. `build.py` takes the file as an argument and prints its sha256; the
images were built from
`c3467843ec1c2574b05fbcfd7147c7bfbcf63ddca8fc2bcb9d117f1bfb1b22e7`
(`MartianMono[wdth,wght].ttf` from <https://github.com/google/fonts/tree/main/ofl/martianmono>).

## Motion

Two things move, nothing else: the outline of the missing cell breathes, and the recorded run advances
through the states it really went through. Both stop under `prefers-reduced-motion`.

## Rules

- The number is never drawn higher than the product would show it. No 100 without proof.
- Green is for 100 only. If something is merely good, it is not green.
- No text below 30 units in a 1280-wide picture (about 9 px on a phone, GitHub's column included). The
  build shrinks a line to fit and never below that; what does not fit is shortened or goes in the README
  as text.
- Every picture has a light and a dark page in mind. Backgrounds are transparent, amber, or the fixed
  dark panel of the recorded run, never white.
- Do not round, shade, outline or stretch the cells.

## Rebuilding

```bash
pip install fonttools
python3 assets/build.py --font "/path/to/MartianMono[wdth,wght].ttf"
```

Add `--site` to regenerate what the website takes from the identity (its type as woff2, the giant 99, icons and
sharing cards); the page itself is built by `node site/build.mjs`. Add `--png` to also render `icon.png` and `social.png`; it needs Google Chrome. `run.svg` is built from
`assets/run.json`, the states of one recorded session. It is regenerated only from a new recording.
