"""Cuts the Web theme's numerals from Ripen's own Inter: one light weight, plain characters only.

    python3 web-digits.py <inter.woff2> <file to write, .woff2>

Needs fonttools and brotli. A fixed weight looks the same in the theme list, whatever theme is on.
"""
import sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

font = TTFont(sys.argv[1])
axes = {a.axisTag: a for a in font['fvar'].axes}
font = instancer.instantiateVariableFont(font, {tag: 250 if tag == 'wght' else a.maxValue if tag == 'opsz' else a.defaultValue for tag, a in axes.items()})
options = subset.Options(layout_features=['kern', 'tnum', 'case'], name_IDs=['*'])
cut = subset.Subsetter(options)
cut.populate(unicodes=range(0x20, 0x7F))
cut.subset(font)
font.flavor = 'woff2'
font.save(sys.argv[2])
