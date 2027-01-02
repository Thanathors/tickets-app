# Pixelify Sans 700 with more readable c, C, e, G, Z, 0, 2 and 5, cut down to just those letters (and their accented
# forms) -> pixel-open-c.woff2.
# Run from this folder with the variable font next to it (github.com/google/fonts, ofl/pixelifysans/PixelifySans[wght].ttf):
#   pip install fonttools brotli
#   python make_c.py
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.ttLib import TTFont
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools import subset
s = instantiateVariableFont(TTFont("PixelifySans[wght].ttf"), {"wght": 700}); cmap = s.getBestCmap()
SHAPES = {
    # same outline as the font's own, with the two right-hand tips cut short (the slit was 35 units tall)
    "c": [(149,-11),(149,74),(61,74),(61,381),(149,381),(149,467),(453,467),(453,381),(542,381),(542,296),
          (414,296),(414,331),(188,331),(188,125),(414,125),(414,160),(542,160),(542,74),(453,74),(453,-11)],
    "C": [(149,-11),(149,74),(61,74),(61,552),(149,552),(149,638),(453,638),(453,552),(542,552),(542,420),
          (414,420),(414,501),(188,501),(188,125),(414,125),(414,211),(542,211),(542,74),(453,74),(453,-11)],
    # the font's own 2 and 5 look like an S: here the 2 has a stepped diagonal and a full flat base,
    # the 5 a full flat top and a straight left side
    "2": [(61,-11),(61,200),(149,200),(149,285),(276,285),(276,370),(414,370),(414,511),(188,511),(188,440),(61,440),
          (61,553),(149,553),(149,638),(453,638),(453,553),(542,553),(542,285),(414,285),(414,200),(276,200),
          (276,115),(542,115),(542,-11)],
    "5": [(149,-11),(149,74),(61,74),(61,190),(188,190),(188,115),(414,115),(414,281),(61,281),(61,638),(542,638),
          (542,511),(188,511),(188,398),(453,398),(453,313),(542,313),(542,74),(453,74),(453,-11)],
    # a short top tip, then a clear gap above the crossbar, which joins the right side (the font's own looks like a 6)
    "G": [(149,-11),(149,74),(61,74),(61,552),(149,552),(149,638),(453,638),(453,552),(542,552),(542,440),(414,440),
          (414,501),(188,501),(188,125),(414,125),(414,230),(276,230),(276,345),(542,345),(542,74),(453,74),(453,-11)],
    # open at the bottom right
    "e": [(149,-11),(149,74),(61,74),(61,381),(149,381),(149,467),(453,467),(453,381),(542,381),(542,190),(188,190),
          (188,95),(414,95),(414,115),(542,115),(542,74),(453,74),(453,-11)],
    # flat top and bottom with a stepped diagonal
    "Z": [(61,-11),(61,170),(149,170),(149,255),(237,255),(237,340),(326,340),(326,425),(414,425),(414,511),(61,511),
          (61,638),(542,638),(542,425),(453,425),(453,340),(365,340),(365,255),(276,255),(276,170),(188,170),(188,115),
          (542,115),(542,-11)],
    "0": [(149,-11),(149,74),(61,74),(61,552),(149,552),(149,638),(453,638),(453,552),(542,552),(542,74),(453,74),
          (453,-11)],
}
# holes, and the dot that tells 0 from O
INNER = {
    "e": [[(188,275),(414,275),(414,362),(188,362)]],
    "0": [[(188,125),(414,125),(414,501),(188,501)], [(263,270),(263,356),(339,356),(339,270)]],
}
gs = s.getGlyphSet()
for ch, pts in SHAPES.items():
    pen = TTGlyphPen(gs)
    for contour in [pts] + INNER.get(ch, []):
        pen.moveTo(contour[0]); [pen.lineTo(p) for p in contour[1:]]; pen.closePath()
    s["glyf"][cmap[ord(ch)]] = pen.glyph()
# the accented letters built from a redrawn one (like é) have to come from this file too
redrawn = {cmap[ord(ch)] for ch in SHAPES}
def uses(name):
    g = s["glyf"][name]
    return name in redrawn or (g.isComposite() and any(uses(c.glyphName) for c in g.components))
chars = sorted(u for u, name in cmap.items() if uses(name))
print("unicode-range:", ", ".join("U+%04X" % u for u in chars))
# rename so it can never be mistaken for the real Pixelify Sans
for rec in s["name"].names:
    if rec.nameID in (1, 3, 4, 6, 16):
        rec.string = {1: "Pixel Open C", 3: "PixelOpenC-Bold", 4: "Pixel Open C Bold", 6: "PixelOpenC-Bold", 16: "Pixel Open C"}[rec.nameID]
opts = subset.Options(); opts.flavor = "woff2"; opts.layout_features = []; opts.name_IDs = ["*"]; opts.notdef_outline = False
sub = subset.Subsetter(opts); sub.populate(unicodes=chars); sub.subset(s)
s.flavor = "woff2"; s.save("pixel-open-c.woff2")
print("ok")
