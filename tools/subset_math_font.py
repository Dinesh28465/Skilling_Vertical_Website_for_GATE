"""Rebuild site/assets/fonts/noto-sans-math-subset.woff2 when the guides start using new math symbols.

The site self-hosts a small slice of Noto Sans Math (SIL OFL): every symbol the site uses that Inter lacks,
so a page downloads it only when it shows one of those. Usage:

    pip install fonttools brotli
    python tools/subset_math_font.py NotoSansMath-Regular.ttf

Get the .ttf from https://fonts.google.com/noto/specimen/Noto+Sans+Math or the npm package
@expo-google-fonts/noto-sans-math. Then paste the printed unicode-range into the "Noto Sans Math"
@font-face rule at the top of site/assets/css/style.css.
"""
import glob
import re
import sys

from fontTools import subset

SITE = 'site/'
# characters Inter's self-hosted files already cover (latin, latin-ext, greek), from their @font-face rules
INTER = [(0x0000, 0x02FF), (0x0370, 0x03FF), (0x1D00, 0x1DBF), (0x1E00, 0x1EFF), (0x2000, 0x206F), (0x20A0, 0x20C4),
         (0x2113, 0x2113), (0x2122, 0x2122), (0x2191, 0x2191), (0x2193, 0x2193), (0x2212, 0x2212), (0x2215, 0x2215),
         (0x2C60, 0x2C7F), (0xA720, 0xA7FF)]

text = ''
for p in glob.glob(SITE + 'assets/data/*.js') + glob.glob(SITE + 'assets/js/*.js') + glob.glob(SITE + '**/*.html', recursive=True):
    t = open(p, encoding='utf-8').read()
    text += re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), t)
used = {ord(c) for c in text if ord(c) > 0x7F and not any(a <= ord(c) <= b for a, b in INTER)}
wanted = used

opts = subset.Options()
opts.flavor = 'woff2'
opts.layout_features = ['*']
font = subset.load_font(sys.argv[1], opts)
sub = subset.Subsetter(opts)
sub.populate(unicodes=sorted(wanted))
sub.subset(font)
subset.save_font(font, SITE + 'assets/fonts/noto-sans-math-subset.woff2', opts)

ranges = []
for c in sorted(font.getBestCmap()):
    if ranges and c == ranges[-1][1] + 1:
        ranges[-1][1] = c
    else:
        ranges.append([c, c])
print('unicode-range: ' + ', '.join(f'U+{a:04X}' if a == b else f'U+{a:04X}-{b:04X}' for a, b in ranges) + ';')
