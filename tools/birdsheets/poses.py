from geo import DUCK, GULL, rot

TUCK = dict(elev=90, fold=1.0)

def W_(sp, p, x, y):
    """точка тела (локальная) → мир для позы p"""
    q = rot((x, y), p['pitch']); return (p['pos'][0] + q[0], p['pos'][1] + q[1])

def stand(sp):
    if sp['name'] == 'duck':
        return dict(pos=(0, 13.2), pitch=12, neck=[72, 78, 55], head=-4, tail=4,
                    feet=[(0.5, 0), (-1.5, 0)], toe=[2, -4], wing=TUCK)
    return dict(pos=(0, 19.5), pitch=16, neck=[62, 80, 60], head=-2, tail=0,
                feet=[(2.5, 0), (0.5, 0)], toe=[0, -4], wing=TUCK)

def walk(sp, ph):
    d = sp['name'] == 'duck'
    a, b = ((6, 0), (-5, 2.2)) if ph == 0 else ((-5, 2.2), (6, 0))
    ta, tb = (0, -35) if ph == 0 else (-35, 0)
    if d:
        return dict(pos=(0, 12.4), pitch=8, neck=[62, 70, 45], head=-6, tail=2,
                    feet=[a, b], toe=[ta, tb], wing=TUCK)
    return dict(pos=(0, 18.6), pitch=12, neck=[50, 72, 50], head=-6, tail=0,
                feet=[(a[0] + 1, a[1]), (b[0] + 1, b[1])], toe=[ta, tb], wing=TUCK)

def sit(sp):
    if sp['name'] == 'duck':
        return dict(pos=(0, 7.1), pitch=3, neck=[70, 95, 40], head=-4, tail=6,
                    feet=[None, None], toe=[0, 0], wing=TUCK)
    return dict(pos=(0, 8.3), pitch=5, neck=[65, 90, 50], head=-2, tail=2,
                feet=[None, None], toe=[0, 0], wing=TUCK)

def oneleg(sp):
    if sp['name'] == 'duck':
        return dict(pos=(0, 13.2), pitch=10, neck=[75, 85, 50], head=-4, tail=4,
                    feet=[(-0.5, 0), None], toe=[0, 0], wing=TUCK)
    return dict(pos=(0, 19.5), pitch=14, neck=[62, 82, 60], head=-2, tail=0,
                feet=[(1.0, 0), None], toe=[0, 0], wing=TUCK)

def swim(sp):
    if sp['name'] == 'duck':
        return dict(pos=(0, 1.8), pitch=-2, neck=[72, 82, 50], head=-4, tail=14,
                    feet=[(1, -8.5), (-4, -8)], toe=[200, 160], wing=TUCK, water=0)
    return dict(pos=(0, 3.6), pitch=-8, neck=[60, 82, 60], head=-4, tail=14,
                feet=[(2, -9), (-3, -8.5)], toe=[200, 160], wing=TUCK, water=0)

def fly(sp, up):
    d = sp['name'] == 'duck'
    p = dict(pos=(0, 0), pitch=-4 if d else -2, tail=0, toe=[195, 190])
    p['neck'] = [8, 2, -4] if d else [22, 8, -2]
    p['head'] = -4 if d else -10
    p['feet'] = [W_(sp, p, -15, -6.5), W_(sp, p, -15.5, -6)] if d else [W_(sp, p, -17, -7), W_(sp, p, -17.5, -6.5)]
    if up: p['wing'] = dict(elev=-62, fold=0.32, sweep=-8)
    else:  p['wing'] = dict(elev=52 if d else 38, fold=0.0, sweep=8, glide=0 if d else 0.25)
    p['ground'] = False
    return p

def prelanding(sp):
    d = sp['name'] == 'duck'
    p = dict(pos=(0, 0), pitch=38 if d else 32, tail=-30, tailLen=1.0, toe=[-25, -35])
    p['neck'] = [52, 25, 0] if d else [55, 25, 5]
    p['head'] = -6
    p['feet'] = [W_(sp, p, 8, -17), W_(sp, p, 6, -17.5)] if d else [W_(sp, p, 10, -19), W_(sp, p, 8, -19.5)]
    p['wing'] = dict(elev=-38, fold=0.08, sweep=22, roll=18)
    p['ground'] = False
    return p

def takeoff(sp):
    if sp['name'] == 'duck':
        p = dict(pos=(0, 24), pitch=48, tail=-10, toe=[-70, -80], water=0, splash=[-4])
        p['neck'] = [70, 45, 20]; p['head'] = 0
        p['feet'] = [W_(sp, p, -2, -20), W_(sp, p, -4, -20)]
        p['wing'] = dict(elev=-82, fold=0.12, sweep=-18)
        return p
    p = dict(pos=(0, 17), pitch=10, tail=-6, toe=[-10, 200], water=0, splash=[4])
    p['neck'] = [28, 12, 0]; p['head'] = -8
    p['feet'] = [(4, -0.3), W_(sp, p, -18, -7)]
    p['wing'] = dict(elev=-30, fold=0.05, sweep=-4)
    return p

def foldseq(sp, s):
    """стадия складывания после посадки, s 0..1"""
    from geo import sm
    p = stand(sp)
    p['wing'] = dict(elev=-90 + 180 * sm(0.55, 1, s), fold=min(1.0, s / 0.8), sweep=0)
    return p
