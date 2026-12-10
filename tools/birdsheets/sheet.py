import math, subprocess
from draw import Fig

FONT = 'font-family="DejaVu Sans, Arial, sans-serif"'

class Sheet:
    def __init__(s, W, title):
        s.W = W; s.y = 0; s.el = []
        s.text(40, 70, title, 40, 'bold'); s.y = 100
    def text(s, x, y, t, size=22, weight='normal', anchor='start', color='#222'):
        t = t.replace('&', '&amp;').replace('<', '&lt;')
        s.el.append('<text x="%.1f" y="%.1f" font-size="%d" font-weight="%s" text-anchor="%s" fill="%s" %s>%s</text>' % (x, y, size, weight, anchor, color, FONT, t))
    def note(s, lines, size=21):
        for l in lines:
            s.y += size * 1.45; s.text(40, s.y, l, size)
        s.y += 14
    def header(s, t):
        s.y += 40; s.text(40, s.y, t, 28, 'bold'); s.y += 12
    def row(s, panels, scale=None, cellH=None, ground=False, grid=5, pad=4.0, dims=None):
        """panels: [(fig, num, caption)]; общий масштаб для ряда"""
        n = len(panels); cw = (s.W - 80) / n
        boxes = []
        for (f, _, _) in panels:
            x0, y0, x1, y1 = f.bbox(); boxes.append((x0 - pad, y0 - pad, x1 + pad, y1 + pad))
        if scale is None:
            scale = min((cw - 70) / (b[2] - b[0]) for b in boxes)
            if cellH: scale = min(scale, min(cellH / (b[3] - b[1]) for b in boxes))
        H = max((b[3] - b[1]) for b in boxes) * scale
        top = s.y + 20
        for k, ((f, num, cap), b) in enumerate(zip(panels, boxes)):
            cx = 40 + cw * k + cw / 2
            bw = (b[2] - b[0]) * scale
            ox = cx - bw / 2 - b[0] * scale
            oy = top + H - (-b[1]) * scale * 0  # placeholder
            # низ рамки выравниваем по нижнему краю ряда
            oy = top + H + b[1] * scale
            # сетка
            g = []
            gx0 = math.floor(b[0] / grid) * grid; gx1 = math.ceil(b[2] / grid) * grid
            gy0 = math.floor(b[1] / grid) * grid; gy1 = math.ceil(b[3] / grid) * grid
            X = lambda x: ox + x * scale; Y = lambda y: oy - y * scale
            for gx in range(int(gx0), int(gx1) + 1, grid):
                c = '#cfd6dc' if gx % 10 else '#aab4bd'
                g.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="%s" stroke-width="1"/>' % (X(gx), Y(gy0), X(gx), Y(gy1), c))
            for gy in range(int(gy0), int(gy1) + 1, grid):
                c = '#cfd6dc' if gy % 10 else '#aab4bd'
                gr = getattr(f, 'ground', ground)
                if gy == 0 and gr: c = '#6b5a45'
                g.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="%s" stroke-width="%d"/>' % (X(gx0), Y(gy), X(gx1), Y(gy), c, 3 if (gy == 0 and gr) else 1))
            s.el += g
            s.el.append('<g transform="translate(%.2f %.2f) scale(%.4f %.4f)">' % (ox, oy, scale, -scale))
            s.el += f.el
            s.el.append('</g>')
            for (kind, a, b_, txt) in f.notes:   # размерные линии, в см
                if kind == 'h':
                    y = Y(b_[1]); s.el.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#1d5fa8" stroke-width="2" marker-start="url(#ar)" marker-end="url(#ar)"/>' % (X(a[0]), y, X(b_[0]), y))
                    s.text((X(a[0]) + X(b_[0])) / 2, y - 8, txt, 19, 'bold', 'middle', '#1d5fa8')
                else:
                    x = X(a[0]); s.el.append('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#1d5fa8" stroke-width="2" marker-start="url(#ar)" marker-end="url(#ar)"/>' % (x, Y(a[1]), x, Y(b_[1])))
                    s.text(x + 8, (Y(a[1]) + Y(b_[1])) / 2 + 6, txt, 19, 'bold', 'start', '#1d5fa8')
            # номер и подпись
            s.el.append('<circle cx="%.1f" cy="%.1f" r="19" fill="#222"/>' % (40 + cw * k + 28, top + 4))
            s.text(40 + cw * k + 28, top + 12, str(num), 21, 'bold', 'middle', '#fff')
            yy = top + H + 34
            for i, line in enumerate(cap.split('\n')):
                s.text(cx, yy + i * 26, line, 21 if i == 0 else 18, 'bold' if i == 0 else 'normal', 'middle', '#222' if i == 0 else '#555')
        s.y = top + H + 34 + 26 * max(len(p[2].split('\n')) for p in panels) + 10
        return scale
    def save(s, path, scale_note=None):
        H = s.y + 40
        svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">' % (s.W, H, s.W, H),
               '<defs><marker id="ar" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1L9,5L0,9z" fill="#1d5fa8"/></marker></defs>',
               '<rect width="100%" height="100%" fill="#fbfaf7"/>'] + s.el + ['</svg>']
        open(path, 'w').write('\n'.join(svg))
        png = path.replace('.svg', '.png')
        subprocess.run(['rsvg-convert', '-o', png, path], check=True)
        return png
