# Pixelify Sans 700 with a more open c and C, cut down to just those two letters -> pixel-open-c.woff2.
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
}
gs = s.getGlyphSet()
for ch, pts in SHAPES.items():
    pen = TTGlyphPen(gs); pen.moveTo(pts[0]); [pen.lineTo(p) for p in pts[1:]]; pen.closePath()
    s["glyf"][cmap[ord(ch)]] = pen.glyph()
# rename so it can never be mistaken for the real Pixelify Sans
for rec in s["name"].names:
    if rec.nameID in (1, 3, 4, 6, 16):
        rec.string = {1: "Pixel Open C", 3: "PixelOpenC-Bold", 4: "Pixel Open C Bold", 6: "PixelOpenC-Bold", 16: "Pixel Open C"}[rec.nameID]
opts = subset.Options(); opts.flavor = "woff2"; opts.layout_features = []; opts.name_IDs = ["*"]; opts.notdef_outline = False
sub = subset.Subsetter(opts); sub.populate(text="cC"); sub.subset(s)
s.flavor = "woff2"; s.save("pixel-open-c.woff2")
print("ok")
