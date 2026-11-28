"""Rebuild the console's small open-counter capitals and numerals with fontTools."""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

rows = {
    '0': '01110 10011 10011 10101 11001 11001 01110',
    '1': '00100 01100 00100 00100 00100 00100 01110',
    '2': '01110 10001 00001 00010 00100 01000 11111',
    '3': '11110 00001 00001 01110 00001 00001 11110',
    '4': '00010 00110 01010 10010 11111 00010 00010',
    '5': '11111 10000 10000 11110 00001 00001 11110',
    '6': '00110 01000 10000 11110 10001 10001 01110',
    '7': '11111 00001 00010 00100 01000 01000 01000',
    '8': '01110 10001 10001 01110 10001 10001 01110',
    '9': '01110 10001 10001 01111 00001 00010 01100',
    'C': '01111 11000 10000 10000 10000 11000 01111',
    'O': '01110 11011 10001 10001 10001 11011 01110',
    'B': '11110 10001 10001 11110 10001 10001 11110',
    'G': '01111 11000 10000 10111 10001 11001 01111',
    'S': '01111 10000 11000 01110 00011 00001 11110',
}
glyphs = {'.notdef': TTGlyphPen(None).glyph()}
for letter, pattern in rows.items():
    pen = TTGlyphPen(None)
    for row, bits in enumerate(pattern.split()):
        for column, bit in enumerate(bits):
            if bit == '1':
                x, y = 48 + column * 96, (6 - row) * 90
                pen.moveTo((x, y))
                for point in [(x, y+90), (x+96, y+90), (x+96, y)]:
                    pen.lineTo(point)
                pen.closePath()
    glyphs[letter] = pen.glyph()
font = FontBuilder(1000, isTTF=True)
font.setupGlyphOrder(list(glyphs))
font.setupCharacterMap({ord(c): c for c in rows})
font.setupGlyf(glyphs)
font.setupHorizontalMetrics({c: (580, 48) for c in glyphs})
font.setupHorizontalHeader(ascent=920, descent=-280)
font.setupNameTable({'familyName': 'Pocket Readout', 'styleName': 'Regular'})
font.setupOS2(sTypoAscender=920, sTypoDescender=-280, usWinAscent=920, usWinDescent=280)
font.setupPost()
font.save(Path(__file__).resolve().parents[1] / 'src/console/fonts/readout.ttf')
