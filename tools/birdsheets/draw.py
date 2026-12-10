import math, random
from math import sin, cos, radians as R
from geo import *

class Fig:
    def __init__(s):
        s.el = []; s.xs = []; s.ys = []; s.notes = []
    def pts(s, P):
        for p in P: s.xs.append(p[0]); s.ys.append(p[1])
    def poly(s, P, fill, stroke=None, sw=1.0, extra='', track=True):
        if track: s.pts(P)
        d = 'M' + 'L'.join('%.2f,%.2f' % p for p in P) + 'Z'
        st = ('stroke="%s" stroke-width="%.2f" vector-effect="non-scaling-stroke" stroke-linejoin="round"' % (stroke, sw)) if stroke else ''
        s.el.append('<path d="%s" fill="%s" %s %s/>' % (d, fill, st, extra))
    def line(s, P, color, w, cap='round', nonscale=True, extra='', track=True):
        if track: s.pts(P)
        d = 'M' + 'L'.join('%.2f,%.2f' % p for p in P)
        ns = 'vector-effect="non-scaling-stroke"' if nonscale else ''
        s.el.append('<path d="%s" fill="none" stroke="%s" stroke-width="%.2f" stroke-linecap="%s" stroke-linejoin="round" %s %s/>' % (d, color, w, cap, ns, extra))
    def circ(s, c, r, fill, stroke=None, sw=1.0, track=True):
        if track: s.pts([(c[0]-r, c[1]-r), (c[0]+r, c[1]+r)])
        st = ('stroke="%s" stroke-width="%.2f" vector-effect="non-scaling-stroke"' % (stroke, sw)) if stroke else ''
        s.el.append('<circle cx="%.2f" cy="%.2f" r="%.2f" fill="%s" %s/>' % (c[0], c[1], r, fill, st))
    def ell(s, c, a, b, ang, fill, stroke=None, sw=1.0):
        s.pts([(c[0]-a, c[1]-a), (c[0]+a, c[1]+a)])
        st = ('stroke="%s" stroke-width="%.2f" vector-effect="non-scaling-stroke"' % (stroke, sw)) if stroke else ''
        s.el.append('<ellipse cx="%.2f" cy="%.2f" rx="%.2f" ry="%.2f" transform="rotate(%.2f %.2f %.2f)" fill="%s" %s/>' % (c[0], c[1], a, b, ang, c[0], c[1], fill, st))
    def raw(s, t): s.el.append(t)
    def bbox(s):
        return min(s.xs), min(s.ys), max(s.xs), max(s.ys)

def smooth_closed(P, k=0.5):
    """Catmull-Rom → кривая (возвращает много точек)."""
    out = []; n = len(P)
    for i in range(n):
        p0, p1, p2, p3 = P[i-1], P[i], P[(i+1) % n], P[(i+2) % n]
        for t in [j/8 for j in range(8)]:
            t2, t3 = t*t, t*t*t
            out.append(tuple(0.5*((2*p1[c]) + (-p0[c]+p2[c])*t + (2*p0[c]-5*p1[c]+4*p2[c]-p3[c])*t2 + (-p0[c]+3*p1[c]-3*p2[c]+p3[c])*t3) for c in (0, 1)))
    return out

UID = [0]
def uid(p):
    UID[0] += 1; return '%s%d' % (p, UID[0])

OUT = '#2b2b2b'
SK = '#c0392b'

# ------------------------------------------------------------------ крыло
def draw_wing_feathers(fig, kind, wp, xf, upper, proj, shade=None):
    """рисует перья + кроющие; xf: (u,v)->3D, proj: 3D->2D"""
    P2 = lambda p: proj(xf(p))
    fs = list(wp['feathers'])
    order = fs if upper else fs[::-1]
    cov_part = ('C', 0, 1)
    def feather(part, i, n, a, ang, L, w):
        base, segs = feather_colors(kind, part, i, n, upper)
        poly = [P2(p) for p in feather_poly(a, ang, L, w, part=part)]
        fig.poly(poly, base, '#4a4f55' if kind == 'gull' else '#3a332b', 0.7)
        for (t0, t1, col) in segs:
            fig.poly([P2(p) for p in feather_poly(a, ang, L, w, t0, t1, part=part)], col, None)
        # стержень
        fig.line([P2(a), P2(add(a, v2(ang, L * 0.92)))], 'rgba(40,40,40,.35)', 0.6)
    cov = [P2(p) for p in wp['cov']]
    cbase, _ = feather_colors(kind, 'C', 0, 1, upper)
    if upper:
        for f_ in order: feather(*f_)
        al = wp['alula']; feather(*al)
        fig.poly(cov, cbase, '#4a4f55', 0.8)
        # белая/чёрная полоса больших кроющих у кряквы
        if kind != 'gull':
            ss = [f_ for f_ in fs if f_[0] == 'S']
            band = [P2(add(f_[3], v2(f_[4], wp_cs(wp, kind) - 0.3))) for f_ in ss]
            fig.line(band, '#f2f0ea', 3.0)
        # чешуя кроющих (пара рядов)
        for (part, i, n, a, ang, L, w) in fs:
            if part in 'SP':
                c = P2(add(a, v2(ang, (2.2 if part == 'S' else 1.8))))
                fig.circ(c, 0.35, 'rgba(0,0,0,.10)', track=False)
    else:
        fig.poly(cov, cbase, '#6d737a', 0.8)
        for f_ in order: feather(*f_)
    return

def wp_cs(wp, kind):
    return 5.5 if kind != 'gull' else 7.0

def wing_bones(fig, wp, xf, proj, alpha=1.0):
    P = [proj(xf(wp[k])) for k in ('S', 'E', 'Wr', 'T')]
    fig.line(P, 'rgba(192,57,43,%.2f)' % alpha, 2.2)
    for p in P: fig.circ(p, 0.45, 'rgba(192,57,43,%.2f)' % alpha, '#fff', 0.8)

# ------------------------------------------------------------------ вид сбоку
def tf(pose, p):
    q = rot(p, pose['pitch'])
    return (pose['pos'][0] + q[0], pose['pos'][1] + q[1])

def draw_side(fig, sp, kind, pose, skel=True):
    pal = palette(kind)
    pitch = pose['pitch']
    # ---- шея / голова
    N0 = tf(pose, sp['neck0'])
    chain = [N0]
    for L, a in zip(sp['neckL'], pose['neck']):
        chain.append(add(chain[-1], v2(a, L)))
    ha = pose['head']
    HC = add(chain[-1], v2(ha, sp['headA'] * 0.45))
    HC = add(HC, v2(ha + 90, sp['headB'] * 0.15))
    # ---- хвост
    tb = tf(pose, sp['tailB'])
    ta = pitch + pose.get('tail', 0)
    tl = sp['tailL'] * pose.get('tailLen', 1.0)
    thick = 3.2 if kind != 'gull' else 3.6
    tail = [add(tb, v2(ta + 90, thick * 0.5)), add(tb, add(v2(ta + 180, tl), v2(ta + 90, 0.5))),
            add(tb, add(v2(ta + 180, tl * 0.98), v2(ta - 90, 0.4))), add(tb, v2(ta - 90, thick * 0.5))]
    torso = [tf(pose, p) for p in smooth_closed(sp['torso'])]
    # ---- ноги
    legs = []
    for li, Fw in enumerate(pose['feet']):
        if Fw is None: legs.append(None); continue
        K = tf(pose, sp['knee'])
        A, F = leg_ik(K, Fw, sp['tib'], sp['tar'])
        legs.append((K, A, F, pose['toe'][li]))
    # ---- крылья
    sh2 = tf(pose, sp['shoulder'])
    wg = pose['wing']
    def mkwing(left):
        w = dict(wg);
        if left and 'far' in pose: w.update(pose['far'])
        wp = wing_plane(sp, w['fold'], w.get('glide', 0), w.get('spread', 1))
        xf, n = wing_xf((sh2[0], sh2[1], (-1 if left else 1) * sp['W'] * 0.36), pitch,
                        w['elev'], w.get('sweep', 0), left, w.get('roll', 0))
        return wp, xf, n
    proj = lambda p: (p[0], p[1])
    far = mkwing(True); near = mkwing(False)
    # ---- дальнее крыло и дальняя нога
    fig.raw('<g style="filter:brightness(.72)">')
    if pose.get('farwing', True):
        draw_wing_feathers(fig, kind if kind != 'drake' else 'drake', far[0], far[1], far[2][2] < 0, proj)
    if len(legs) > 1 and legs[1]: draw_leg(fig, sp, kind, legs[1], pal)
    fig.raw('</g>')
    if legs and legs[0]: draw_leg(fig, sp, kind, legs[0], pal)
    # ---- тело: сначала контуры всех частей, потом заливки
    nw = sp['neckW']
    def body_pass(outline):
        o = 0.35 if outline else 0.0
        col = (lambda c: OUT) if outline else (lambda c: c)
        fig.poly(tail, col(pal['tail']), OUT if outline else None, 2.4 if outline else 1)
        fig.poly(torso, col(pal['body']), OUT if outline else None, 2.4 if outline else 1)
        for i in range(3):
            fig.line([chain[i], chain[i + 1]], col(pal['neck'][i]), nw[i] + 2 * o, nonscale=False)
        fig.ell(HC, sp['headA'] + o, sp['headB'] + o, ha, col(pal['head']))
    body_pass(True); body_pass(False)
    # пятна на теле
    cid = uid('c')
    fig.raw('<clipPath id="%s"><path d="M%sZ"/></clipPath>' % (cid, 'L'.join('%.2f,%.2f' % p for p in torso)))
    fig.raw('<g clip-path="url(#%s)">' % cid)
    if kind == 'drake':
        fig.ell(tf(pose, (13, -0.5)), 7.5, 9.5, pitch, pal['breast'])
        fig.poly([tf(pose, p) for p in [(-11, 9), (-20, 9), (-20, -9), (-12.5, -9)]], pal['rear'])
        fig.poly([tf(pose, p) for p in [(-11, 9), (-12.5, -9), (-11.5, -9), (-10, 9)]], '#f0eee8')
    if kind == 'hen':
        rnd = random.Random(3)
        for _ in range(70):
            x, y = rnd.uniform(-17, 15), rnd.uniform(-8, 8)
            p = tf(pose, (x, y)); q = tf(pose, (x + 1.6, y + 0.5))
            fig.line([p, lp(p, q, .5), q], pal['mott'], 1.6, track=False)
    if kind == 'gull':
        fig.poly([tf(pose, p) for p in [(10, 9.5), (-17, 9.5), (-17, 5), (10, 6.6)]], pal['mantle'])
    fig.raw('</g>')
    if kind == 'drake':
        # чёрные завитки хвоста и белое ожерелье
        c0 = add(tb, v2(ta + 168, 2.6))
        fig.line([c0, add(c0, v2(ta + 95, 1.6)), add(add(c0, v2(ta + 95, 1.6)), v2(ta + 10, 1.2))], '#1c1c1c', 3.0)
        rp = lp(chain[1], chain[2], 0.1)
        fig.line([rp, lp(chain[1], chain[2], 0.22)], '#f4f2ec', nw[1], nonscale=False, cap='butt')
    if kind == 'hen':
        # тёмная полоса через глаз
        fig.line([add(HC, v2(ha + 180, sp['headA'] * 0.7)), add(HC, v2(ha, sp['headA'] * 0.7))], '#4a3522', 2.0)
    # ---- клюв и глаз
    bb = add(HC, v2(ha, sp['headA'] * 0.86)); bb = add(bb, v2(ha - 90, sp['headB'] * 0.18))
    ba = ha + pose.get('bill', 0)
    bill = [add(bb, rot(p, ba)) for p in sp['bill']]
    fig.poly(bill, pal['billc'], OUT, 1.6)
    if kind == 'gull':
        fig.circ(add(bb, rot((4.1, -0.62), ba)), 0.42, '#d23a2a')
    else:
        fig.circ(add(bb, rot((5.15, 0.0), ba)), 0.38, '#2a2620')
        if kind == 'hen':
            fig.ell(add(bb, rot((2.6, 0.25), ba)), 1.6, 0.42, ba, '#4a3a2a')
    eye = add(HC, rot((sp['headA'] * 0.32, sp['headB'] * 0.22), ha))
    if kind == 'gull':
        fig.circ(eye, 0.55, pal['eye'], '#c43a2a', 2.0); fig.circ(eye, 0.2, '#111')
    else:
        fig.circ(eye, 0.42, pal['eye'])
    # ---- ближнее крыло
    if pose.get('nearwing', True):
        draw_wing_feathers(fig, kind, near[0], near[1], near[2][2] > 0, proj)
    # ---- вода
    wl = pose.get('water')
    if wl is not None:
        x0, y0, x1, y1 = fig.bbox()
        fig.raw('<rect x="%.2f" y="%.2f" width="%.2f" height="%.2f" fill="rgba(70,120,160,.55)"/>' % (x0 - 8, y0 - 6, x1 - x0 + 16, wl - y0 + 6))
        fig.line([(x0 - 8, wl), (x1 + 8, wl)], '#3c6e93', 2.0)
        for sx in pose.get('splash', []):
            for k in range(-3, 4):
                fig.line([(sx + k * 1.2, wl), (sx + k * 2.4, wl + 3 + 2 * (3 - abs(k)))], 'rgba(90,150,200,.9)', 1.6)
    # ---- скелет
    if skel:
        hipw = tf(pose, sp['hip'])
        sp_line = [tb, hipw, tf(pose, (sp['shoulder'][0], sp['shoulder'][1] - 3)), chain[0]] + chain[1:] + [HC]
        fig.line(sp_line, 'rgba(192,57,43,.85)', 1.8)
        for p in chain + [HC, hipw]: fig.circ(p, 0.35, SK, track=False)
        for lg in legs:
            if not lg: continue
            K, A, F, toe = lg
            fig.line([hipw, K, A, F, add(F, v2(toe, sp['toe']))], 'rgba(192,57,43,.85)', 1.8)
            for p in (K, A, F): fig.circ(p, 0.35, SK, track=False)
        wing_bones(fig, near[0], near[1], proj)
    return dict(chain=chain, HC=HC, bill=bill, tail=tail, near=near)

def draw_leg(fig, sp, kind, lg, pal):
    K, A, F, toe = lg
    lc = sp['leg']
    # голень: верх в перьях, низ голый
    m = lp(K, A, 0.62 if kind == 'gull' else 0.85)
    fig.line([K, A], OUT, (sp['legw'] * 1.6) + 0.35, nonscale=False)
    fig.line([K, m], pal['body'], sp['legw'] * 1.6, nonscale=False)
    fig.line([m, A], lc, sp['legw'] * 1.1, nonscale=False)
    fig.line([A, F], OUT, sp['legw'] + 0.35, nonscale=False)
    fig.line([A, F], lc, sp['legw'], nonscale=False)
    d = v2(toe, sp['toe']); n = v2(toe + 90, 1)
    web = [add(F, (n[0]*0.35, n[1]*0.35)), add(add(F, d), (n[0]*0.45, n[1]*0.45)),
           add(add(F, d), (-n[0]*0.25, -n[1]*0.25)), add(F, v2(toe + 180, sp['toe'] * 0.22)),
           add(F, (-n[0]*0.3, -n[1]*0.3))]
    fig.poly(web, lc, OUT, 1.2)
