"""Плоские схемы птиц: геометрия (см), птица смотрит в +x, y вверх, z — правый бок."""
import math, random
from math import sin, cos, radians as R

def sm(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
def lerp(a, b, t): return a + (b - a) * t
def lp(p, q, t): return (lerp(p[0], q[0], t), lerp(p[1], q[1], t))
def v2(a, L): return (cos(R(a)) * L, sin(R(a)) * L)
def add(p, q): return (p[0] + q[0], p[1] + q[1])
def rot(p, a): c, s = cos(R(a)), sin(R(a)); return (p[0]*c - p[1]*s, p[0]*s + p[1]*c)

# ---------------------------------------------------------------- виды
DUCK = dict(
    name='duck',
    torso=[(15,0),(14,4),(10,6.8),(3,7.6),(-5,7.2),(-11,5.5),(-15.5,3),(-17,0.5),
           (-16,-2),(-12,-5),(-5,-7.2),(3,-7.4),(10,-5.5),(14,-3)],
    W=14.5, shoulder=(7.5,6.5), neck0=(12.5,3.5), hip=(-3,-3), knee=(0,-4.5),
    tib=7.0, tar=4.6, toe=5.6, legw=0.8, tailB=(-15.5,1.4), tailL=10.5, tailW=9,
    neckL=[4.5,4.5,3.6], neckW=[7.2,5.6,4.8], headA=3.6, headB=2.8,
    bill=[(0,1.1),(1.5,0.75),(4,0.6),(5.3,0.35),(5.6,-0.1),(5.1,-0.5),(1,-0.75),(0,-0.95)],
    billTop=2.6,
    wing=dict(hum=7.0, uln=6.8, hand=7.5,
              prim=[14,15,16,17,17.5,18,18.5,18.5,18,16.5], pw=4.3,
              ns=12, sl=11.5, sw=3.9, nt=4, tl=11, tw=3.8, cs=5.5, cp=5.0),
    leg='#e98a2b')
GULL = dict(
    name='gull',
    torso=[(15,0.5),(13.5,5.5),(9,8.2),(2,8.8),(-6,7.8),(-13,5.2),(-17,2.2),(-17.5,-0.5),
           (-14,-4),(-7,-7.8),(1,-8.6),(9,-7),(13.5,-3.5)],
    W=15.5, shoulder=(8,7.5), neck0=(13,5.5), hip=(-1.5,-4), knee=(1.5,-5),
    tib=9.0, tar=6.6, toe=6.0, legw=0.75, tailB=(-16.5,1.4), tailL=14.0, tailW=13,
    neckL=[3.0,2.8,2.4], neckW=[10.5,9.4,8.2], headA=4.2, headB=3.6,
    bill=[(0,0.95),(2.5,0.75),(4.4,0.75),(5.3,0.4),(5.7,-0.25),(5.3,-0.4),(4.3,-0.6),
          (3.8,-1.05),(1.5,-0.85),(0,-0.95)],
    billTop=1.3,
    wing=dict(hum=11.0, uln=12.5, hand=11.0,
              prim=[22,23.5,25,26.5,28,29.5,31,31.5,31,29.5], pw=5.6,
              ns=14, sl=15.5, sw=4.6, nt=5, tl=15, tw=4.6, cs=7.0, cp=6.0),
    leg='#e3a7a0')

# окраска: верх / низ крыла, тело
def palette(kind):
    if kind == 'gull':
        return dict(body='#f6f6f2', head='#f6f6f2', neck=['#f6f6f2']*3, tail='#f4f4f0',
                    mantle='#b9c1c8', line='#3b4046', billc='#e9c23c', eye='#f1e6a0')
    if kind == 'drake':
        return dict(body='#b5b3ad', head='#1f6040', neck=['#6b3a26', '#1f6040', '#1f6040'],
                    tail='#ece9e2', breast='#6e3c27', rear='#1c1c1c', line='#2a2723',
                    billc='#d9c63c', eye='#1a1208', back='#7a6f62')
    return dict(body='#a07c52', head='#8f6d47', neck=['#a07c52', '#8f6d47', '#8f6d47'],
                tail='#9a774f', line='#2a2218', billc='#c8743a', eye='#1a1208', mott='#5b4128')

def feather_colors(kind, part, i, n, upper):
    """→ (base, [(t0,t1,color)...], tipwhite)"""
    if kind == 'gull':
        if part == 'P':
            k = i - 4
            seg = []
            if k >= 0:
                t0 = lerp(0.80, 0.42, k / 5)
                seg.append((t0, 1.0, '#1e1f22'))
                if i == 9: seg.append((0.80, 0.91, '#f4f4f0'))
                if i == 8: seg.append((0.86, 0.91, '#f4f4f0'))
            seg.append((0.965, 1.0, '#f4f4f0'))
            return ('#b9c1c8' if upper else '#dfe3e6'), seg
        if part == 'S': return ('#b9c1c8' if upper else '#eef0f0'), [(0.84, 1, '#f4f4f0')]
        if part == 'T': return ('#b9c1c8' if upper else '#eef0f0'), [(0.72, 1, '#f4f4f0')]
        if part == 'C': return ('#b9c1c8' if upper else '#f4f4f0'), []
        if part == 'A': return ('#b9c1c8' if upper else '#f4f4f0'), []
    hen = kind == 'hen'
    if part == 'P': return ('#7d766d' if upper else '#b9b5ae'), []
    if part == 'S':
        if not upper: return '#bdb9b2', []
        return '#7d766d', [(0.18, 0.82, '#2f49a8'), (0.82, 0.9, '#141414'), (0.9, 1, '#f2f0ea')]
    if part == 'T': return (('#7a6048' if hen else '#8e8a83') if upper else '#d8d5cf'), []
    if part == 'C': return (('#7d6448' if hen else '#8f877c') if upper else '#ebe8e1'), []
    if part == 'A': return ('#7d766d' if upper else '#d8d5cf'), []

# ---------------------------------------------------------------- крыло в своей плоскости
# u — наружу (вдоль размаха), v — вперёд. Углы от +u к +v.
OPEN = (8, -4, -14)
FOLD = (-64, 70, -100)

def wing_plane(sp, f, glide=0.0, spread=1.0):
    W = sp['wing']
    s = 0.5 * f + 0.5 * sm(0, 1, f); s3 = 0.5 * max(0, (f - 0.05) / 0.95) + 0.5 * sm(0.08, 1, f)
    o1, o2, o3 = OPEN[0], OPEN[1] - 4 * glide, OPEN[2] - 22 * glide
    t1 = lerp(o1, FOLD[0], s); t2 = lerp(o2, FOLD[1], s); t3 = lerp(o3, FOLD[2], s3)
    S = (0.0, 0.0); E = add(S, v2(t1, W['hum'])); Wr = add(E, v2(t2, W['uln']))
    T = add(Wr, v2(t3, W['hand']))
    fs = []
    P = W['prim']; n = len(P)
    for i in range(n - 1, -1, -1):              # снизу вверх: дальние под ближними
        k = i / (n - 1)
        a = lp(Wr, T, 0.10 + 0.88 * k ** 0.85)
        oang = o3 - lerp(80, 3, k) * spread
        fang = -92 + 1.2 * k
        fs.append(('P', i, n, a, lerp(oang, fang, s3), P[i], W['pw']))
    ns = W['ns']
    for j in range(ns):                         # от запястья к локтю
        k = j / (ns - 1)
        a = lp(Wr, E, 0.06 + 0.9 * k)
        oang = o2 - 92 - 6 * k * spread
        fang = -91 + 1.0 * k
        L = W['sl'] * (1 - 0.06 * k)
        fs.append(('S', j, ns, a, lerp(oang, fang, s), L, W['sw']))
    nt = W['nt']
    for j in range(nt):
        k = j / max(1, nt - 1)
        a = lp(E, S, 0.08 + 0.55 * k)
        oang = -104 - 8 * k
        fang = -92 - 2 * k
        fs.append(('T', j, nt, a, lerp(oang, fang, s), W['tl'] * (1 - 0.25 * k), W['tw']))
    # кроющие: передний край плечо→запястье→кисть, задний — по основаниям перьев
    cov = [S, Wr, T]
    for (part, i, n_, a, ang, L, w) in fs:
        if part == 'P': cov.append(add(a, v2(ang, W['cp'] * (0.6 + 0.4 * i / (n_ - 1)))))
    for (part, i, n_, a, ang, L, w) in fs:
        if part == 'S': cov.append(add(a, v2(ang, W['cs'])))
    for (part, i, n_, a, ang, L, w) in fs:
        if part == 'T': cov.append(add(a, v2(ang, W['cs'] * 0.8)))
    alula = ('A', 0, 1, Wr, t3 + 12 + 20 * s3, W['hand'] * 0.55, W['pw'] * 0.7)
    return dict(S=S, E=E, Wr=Wr, T=T, feathers=fs, cov=cov, alula=alula,
                angles=(t1, t2, t3))

def feather_poly(a, ang, L, w, t0=0.0, t1=1.0, part='P'):
    d = v2(ang, 1); n = (-d[1], d[0])
    prof = [(0.0, 0.18), (0.12, 0.42), (0.35, 0.5), (0.7, 0.48), (0.9, 0.38), (0.97, 0.22), (1.0, 0.0)]
    if part == 'P': prof = [(0.0, 0.16), (0.15, 0.4), (0.4, 0.5), (0.75, 0.44), (0.92, 0.3), (0.99, 0.12), (1.0, 0.0)]
    def W_(t):
        for (ta, wa), (tb, wb) in zip(prof, prof[1:]):
            if ta <= t <= tb: return lerp(wa, wb, (t - ta) / (tb - ta + 1e-9))
        return 0
    ts = [t0] + [p[0] for p in prof if t0 < p[0] < t1] + [t1]
    up = [(a[0] + d[0]*L*t + n[0]*w*W_(t), a[1] + d[1]*L*t + n[1]*w*W_(t)) for t in ts]
    dn = [(a[0] + d[0]*L*t - n[0]*w*W_(t)*0.8, a[1] + d[1]*L*t - n[1]*w*W_(t)*0.8) for t in ts]
    return up + dn[::-1]

# ---------------------------------------------------------------- 3D крыла
def wing_xf(shoulder3, pitch, elev, sweep, left=False, roll=0.0):
    """точка плоскости (u,v) → 3D. elev: −90 поднято вверх, 0 горизонтально, +90 вниз."""
    def f(p):
        u, v = p
        x, y, z = v, 0.0, u
        if roll:   # поворот плоскости вокруг размаха (атака)
            c, s_ = cos(R(roll)), sin(R(roll)); x, y = x*c - y*s_, x*s_ + y*c
        c, s_ = cos(R(elev)), sin(R(elev)); y, z = y*c - z*s_, y*s_ + z*c
        c, s_ = cos(R(sweep)), sin(R(sweep)); x, z = x*c + z*s_, -x*s_ + z*c
        c, s_ = cos(R(pitch)), sin(R(pitch)); x, y = x*c - y*s_, x*s_ + y*c
        if left: z = -z
        return (shoulder3[0] + x, shoulder3[1] + y, shoulder3[2] + z)
    # нормаль верхней поверхности
    n = (0.0, 1.0, 0.0)
    x, y, z = n
    if roll: c, s_ = cos(R(roll)), sin(R(roll)); x, y = x*c - y*s_, x*s_ + y*c
    c, s_ = cos(R(elev)), sin(R(elev)); y, z = y*c - z*s_, y*s_ + z*c
    c, s_ = cos(R(sweep)), sin(R(sweep)); x, z = x*c + z*s_, -x*s_ + z*c
    c, s_ = cos(R(pitch)), sin(R(pitch)); x, y = x*c - y*s_, x*s_ + y*c
    if left: z = -z
    return f, (x, y, z)

# ---------------------------------------------------------------- нога
def leg_ik(K, F, lt, la):
    dx, dy = F[0] - K[0], F[1] - K[1]
    d = math.hypot(dx, dy)
    d = max(abs(lt - la) + 0.05, min(lt + la - 0.02, d))
    base = math.atan2(dy, dx)
    a = math.acos(max(-1, min(1, (lt*lt + d*d - la*la) / (2*lt*d))))
    best = None
    for sgn in (1, -1):
        A = (K[0] + cos(base + sgn*a)*lt, K[1] + sin(base + sgn*a)*lt)
        cr = dx*(A[1]-K[1]) - dy*(A[0]-K[0])
        if cr < 0: best = A
    Fr = (K[0] + cos(base)*d, K[1] + sin(base)*d)
    # фактическая точка ступни
    ang = math.atan2(Fr[1]-best[1], Fr[0]-best[0])
    Fr = (best[0] + cos(ang)*la, best[1] + sin(ang)*la)
    return best, Fr

for _sp, _k in ((DUCK, 1.06), (GULL, 1.04)):
    _sp['torso'] = [(x * _k, y) for x, y in _sp['torso']]
    _sp['tailB'] = (_sp['tailB'][0] * _k, _sp['tailB'][1])
