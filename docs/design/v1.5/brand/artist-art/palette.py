"""How the artwork colours in the drawings were made. Reference only: port the idea, not the code.
Input: a Pillow RGB image. Output: [paper, ink, main, second] = --a1 to --a4."""
import colorsys
lum = lambda c: (.299*c[0] + .587*c[1] + .114*c[2]) / 255
def pal(im):
    q = im.resize((80, 80)).quantize(12, kmeans=2); p = q.getpalette()[:36]; cs = sorted(((n, tuple(p[i*3:i*3+3])) for n, i in q.getcolors()), reverse=True)
    sat = lambda c: colorsys.rgb_to_hsv(*[v/255 for v in c])[1]; lab_ = [c for _, c in cs]
    dark = min(lab_, key=lum); light = max(lab_, key=lum); acc = max(lab_, key=lambda c: sat(c) * (1 - abs(lum(c) - .5)))
    rest = [c for c in lab_ if c not in (dark, light, acc)] or [acc]; mid = max(rest, key=lambda c: min(sum(abs(a-b) for a, b in zip(c, o)) for o in (dark, light, acc)))
    def lift(c, lo, hi):
        h, s, v = colorsys.rgb_to_hsv(*[x/255 for x in c]); s = min(s, .78)
        for _ in range(40):
            l = lum([x*255 for x in colorsys.hsv_to_rgb(h, s, v)])
            if l < lo: v = min(1, v + .04); s = s if v < 1 else max(0, s - .04)
            elif l > hi: v = max(0, v - .04)
            else: break
        return '#%02X%02X%02X' % tuple(round(x*255) for x in colorsys.hsv_to_rgb(h, s, v))
    return [lift(light, .78, .93), lift(dark, .10, .24), lift(acc, .40, .62), lift(mid, .50, .74)]
