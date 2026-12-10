import math
from draw import *
from poses import *

def draw_wing_plane(fig, sp, kind, f, labels=False):
    """вид сверху на правое крыло: x = u (наружу), y = v (вперёд)"""
    wp = wing_plane(sp, f)
    xf = lambda p: (p[0], p[1], 0)
    proj = lambda p: (p[0], p[1])
    # край тела
    W = sp['W']
    body = [(-0.6, 9), (-W * 0.42, 9), (-W * 0.42, -30), (-0.6, -30)]
    fig.poly([(x, y) for x, y in body], '#ebe8e2', None)
    fig.line([(-0.6, 9), (-0.6, -30)], '#9a958c', 1.5, extra='stroke-dasharray="6 5"')
    draw_wing_feathers(fig, kind, wp, xf, True, proj)
    wing_bones(fig, wp, xf, proj)
    if labels:
        for k, t in (('S', 'плечо'), ('E', 'локоть'), ('Wr', 'запястье'), ('T', 'кисть')):
            fig.notes.append(('lbl', wp[k], None, t))
    return wp

def draw_front(fig, sp, kind):
    pal = palette(kind)
    g = kind == 'gull'
    W = sp['W']
    bh = 15.5 if not g else 17.0
    by = 13.2 if not g else 19.5
    lx = W * (0.26 if not g else 0.2)
    # ноги
    for s_ in (-1, 1):
        fig.line([(s_ * lx, by - 4), (s_ * lx * 1.05, 0.6)], OUT, sp['legw'] + 0.3, nonscale=False)
        fig.line([(s_ * lx, by - 4), (s_ * lx * 1.05, 0.6)], sp['leg'], sp['legw'], nonscale=False)
        fig.ell((s_ * lx * 1.1, 0.5), 2.4 if not g else 2.2, 0.7, 0, sp['leg'], OUT, 1.2)
    # тело, крылья по бокам, шея, голова
    hy = by + (16 if not g else 15)
    def body_pass(o):
        c = (lambda x: OUT) if o else (lambda x: x)
        e = 0.35 if o else 0
        fig.ell((0, by), W / 2 + e, bh / 2 + e, 0, c(pal['body']))
        fig.line([(0, by + 4), (0, hy - 2)], c(pal['neck'][1]), (6.0 if not g else 9.0) + 2 * e, nonscale=False)
        fig.ell((0, hy), (2.6 if not g else 3.6) + e, (2.9 if not g else 3.5) + e, 0, c(pal['head']))
    body_pass(True); body_pass(False)
    if kind == 'drake':
        fig.ell((0, by + 2.5), W / 2 * 0.78, bh / 2 * 0.62, 0, pal['breast'])
        fig.line([(-2.9, by + 8.2), (2.9, by + 8.2)], '#f4f2ec', 1.0, nonscale=False)
        fig.line([(0, by + 8.8), (0, hy - 2)], pal['head'], 5.6, nonscale=False)
    wc = '#b9c1c8' if g else ('#7d6448' if kind == 'hen' else '#8f877c')
    for s_ in (-1, 1):
        fig.ell((s_ * (W / 2 - 1.2), by + 1.5), 2.2, bh / 2 * 0.8, s_ * 6, wc, OUT, 1.0)
    # клюв и глаза
    if g:
        fig.poly([(-0.65, hy - 0.4), (0.65, hy - 0.4), (0.4, hy - 2.6), (-0.4, hy - 2.6)], pal['billc'], OUT, 1.2)
        for s_ in (-1, 1): fig.circ((s_ * 2.6, hy + 0.6), 0.5, pal['eye'], '#c43a2a', 2.0)
    else:
        fig.ell((0, hy - 2.0), 1.25, 2.2, 0, pal['billc'], OUT, 1.2)
        for s_ in (-1, 1): fig.circ((s_ * 2.1, hy + 0.7), 0.4, pal['eye'])

def draw_top_flight(fig, sp, kind, glide):
    """вид сверху в полёте: X = z (вправо), Y = x (вперёд)"""
    pal = palette(kind)
    g = kind == 'gull'
    W = sp['W']
    xs = [p[0] for p in sp['torso']]; x0, x1 = min(xs), max(xs)
    proj = lambda p: (p[2], p[0])
    sh = sp['shoulder']
    for left in (True, False):
        wp = wing_plane(sp, 0.0, glide)
        xf, n = wing_xf((sh[0], 0, (-1 if left else 1) * W * 0.36), 0, 0, 0, left)
        draw_wing_feathers(fig, kind, wp, xf, True, proj)
    # хвост
    tb = sp['tailB'][0]; tl = sp['tailL']; tw = sp['tailW']
    tail = [(-W * 0.25, tb), (-tw / 2, tb - tl * 0.95), (0, tb - tl * (1.0 if g else 1.05)), (tw / 2, tb - tl * 0.95), (W * 0.25, tb)]
    fig.poly(tail, pal['tail'], OUT, 1.6)
    # тело
    pts = []
    for i in range(41):
        t = i / 40; x = lerp(x1, x0, t)
        c = (x0 + x1) / 2 + 2; h = (x1 - x0) / 2 + 1
        w = W / 2 * max(0, 1 - ((x - c) / h) ** 2) ** 0.5
        pts.append((w, x))
    body = pts + [(-p[0], p[1]) for p in pts[::-1]]
    nl = sum(sp['neckL']) * (1.0 if not g else 0.9)
    n0 = sp['neck0'][0]
    hx = n0 + nl + sp['headA'] * 0.4
    for o in (True, False):
        c = (lambda x: OUT) if o else (lambda x: x); e = 0.35 if o else 0
        fig.poly(body, c(pal['body']), OUT if o else None, 2.0 if o else 1)
        fig.line([(0, n0 - 2), (0, n0 + nl)], c(pal['neck'][1]), (sp['neckW'][1] * 0.85) + 2 * e, nonscale=False)
        fig.ell((0, hx), sp['headB'] * 0.85 + e, sp['headA'] + e, 0, c(pal['head']))
    if kind == 'gull':
        fig.ell((0, 3), W / 2 * 0.8, 9, 0, pal['mantle'])
    bw = 1.25 if not g else 0.65
    by = hx + sp['headA'] * 0.85
    fig.poly([(-bw * 0.9, by), (bw, by), (bw * (1.05 if not g else 0.6), by + 5.4), (-bw * (1.05 if not g else 0.6), by + 5.4)], pal['billc'], OUT, 1.2)
    span = fig.bbox()
    return span
