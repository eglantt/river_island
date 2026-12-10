from views import *
from sheet import Sheet
import sys

KINDS = [(DUCK, 'drake', 'Кряква, селезень'), (DUCK, 'hen', 'Кряква, утка'), (GULL, 'gull', 'Серебристая чайка')]

def mk(fn, *a, **k):
    f = Fig(); r = fn(f, *a, **k); return f, r

def dimside(f):
    x0, y0, x1, y1 = f.bbox()
    f.notes.append(('h', (x0, 0), (x1, -4), 'длина %.0f см' % (x1 - x0)))
    f.notes.append(('v', (x1 + 2, 0), (x1 + 2, y1), 'высота %.0f' % y1))
    f.pts([(x0, -6), (x1 + 8, 0)])

# ---------------------------------------------------------------- лист 1
def sheet1():
    sh = Sheet(2400, 'Лист 1. Пропорции (сетка 5 см, все птицы в одном масштабе)')
    sh.note(['Реальные размеры:  кряква — длина 50–65 см, размах 81–98 см, ~1,1 кг;  серебристая чайка — длина 55–67 см, размах 125–155 см, ~1,1 кг.',
             'Красным — скелет: позвоночник, шея, ноги (бедро–колено скрыты в теле), кости крыла. Голубым — измерения по схеме.'])
    sh.header('Сбоку, стоя')
    row = []
    for i, (sp, k, t) in enumerate(KINDS):
        f = Fig(); draw_side(f, sp, k, stand(sp)); dimside(f)
        row.append((f, i + 1, t))
    sc = sh.row(row, ground=True)
    sh.header('Спереди, стоя')
    row = []
    for i, (sp, k, t) in enumerate(KINDS):
        f = Fig(); draw_front(f, sp, k)
        x0, y0, x1, y1 = f.bbox()
        f.notes.append(('h', (x0, 0), (x1, -3), 'ширина %.0f' % (x1 - x0)))
        f.pts([(x0 - 10, -5), (x1 + 10, y1)])
        row.append((f, i + 4, t))
    sh.row(row, scale=sc, ground=True)
    sh.header('Сверху, в полёте (крылья раскрыты)')
    row = []
    for i, (sp, k, t) in [(0, KINDS[0]), (2, KINDS[2])]:
        f = Fig(); draw_top_flight(f, sp, k, 0.15 if k != 'gull' else 0.45)
        x0, y0, x1, y1 = f.bbox()
        f.notes.append(('h', (x0, 0), (x1, y0 - 3), 'размах %.0f см' % (x1 - x0)))
        f.pts([(x0, y0 - 6)])
        row.append((f, 7 + (i > 0), t + ' — сверху'))
    sh.row(row, scale=sc * 0.85)
    return sh.save('/home/claude/birdsheets/list1_proportions.svg')

# ---------------------------------------------------------------- лист 2
STAGES = [0, 0.25, 0.5, 0.75, 1.0]
SNAMES = ['0 — раскрыто', '0,25 — кисть пошла назад', '0,5 — запястье вперёд, «Z»', '0,75 — Z сжата', '1 — сложено']

def sheet2():
    sh = Sheet(2400, 'Лист 2. Складывание крыла')
    sh.note(['Верхний ряд — правое крыло сверху, голова вверху, слева пунктиром край тела. Всё движение — в плоскости крыла, как веер; ничего не переворачивается.',
             'Локоть и запястье связаны: один параметр 0…1 ведёт и кости, и перья. Дальние перья уходят под ближние: первостепенные под второстепенные, те под третьестепенные.',
             'Нижний ряд — та же птица сбоку: крылья подняты над спиной, складываются, потом пакет опускается к боку (как после посадки). Левое крыло — точное зеркало правого.'])
    n = 1
    for sp, k, t in (KINDS[0], KINDS[2]):
        sh.header(t + ' — крыло сверху')
        row = []
        for i, s in enumerate(STAGES):
            f = Fig(); draw_wing_plane(f, sp, k, s, labels=False)
            row.append((f, n, SNAMES[i])); n += 1
        sh.row(row)
        sh.header(t + ' — сбоку, после посадки')
        row = []
        for i, s in enumerate(STAGES):
            f = Fig(); draw_side(f, sp, k, foldseq(sp, s), skel=True)
            row.append((f, n, ['крылья подняты', 'кисть назад', 'Z над спиной', 'опускает', 'прижато к боку'][i])); n += 1
        sh.row(row, ground=True)
    return sh.save('/home/claude/birdsheets/list2_wingfold.svg')

# ---------------------------------------------------------------- лист 3
POSES = [('стоит', stand), ('идёт, фаза 1', lambda sp: walk(sp, 0)), ('идёт, фаза 2', lambda sp: walk(sp, 1)),
         ('сидит на берегу', sit), ('на одной ноге', oneleg),
         ('плывёт', swim), ('полёт: крыло вверху', lambda sp: fly(sp, True)), ('полёт: крыло внизу', lambda sp: fly(sp, False)),
         ('перед посадкой', prelanding), ('взлёт', takeoff)]
NOTES = {('duck', 'взлёт'): 'прыжок вверх с воды', ('gull', 'взлёт'): 'разбег по воде',
         ('duck', 'перед посадкой'): 'лапы вперёд, хвост вниз', ('gull', 'перед посадкой'): 'лапы вперёд, хвост веером вниз',
         ('duck', 'полёт: крыло вверху'): 'шея вытянута вперёд', ('gull', 'полёт: крыло вверху'): 'шея короткая, «пальцы» врозь',
         ('duck', 'на одной ноге'): 'вторая нога в перьях', ('gull', 'на одной ноге'): 'вторая нога в перьях',
         ('duck', 'плывёт'): 'в воде ~1/3 тела', ('gull', 'плывёт'): 'сидит высоко, хвост вверх'}

def sheet3():
    sh = Sheet(2400, 'Лист 3. Позы (вид сбоку, сетка 5 см)')
    sh.note(['Каждая фигура — одна поза; в анимации между ними будут плавные переходы. Тёмным — дальняя нога и дальнее крыло.'])
    n = 1
    rows = []
    for sp, k, t in (KINDS[0], KINDS[2]):
        for half in (0, 1):
            row = []
            for name, fn in POSES[half * 5:(half + 1) * 5]:
                f = Fig(); p = fn(sp); draw_side(f, sp, k, p)
                if p.get('ground', True) is False: f.ground = False
                cap = name + ('\n' + NOTES[(sp['name'], name)] if (sp['name'], name) in NOTES else '')
                row.append((f, n, cap)); n += 1
            rows.append((t, row))
    # общий масштаб
    for i, (t, row) in enumerate(rows):
        if i % 2 == 0: sh.header(t)
        sh.row(row, scale=6.2, ground=True)
    return sh.save('/home/claude/birdsheets/list3_poses.svg')

if __name__ == '__main__':
    which = sys.argv[1:] or ['1', '2', '3']
    for w in which: print({'1': sheet1, '2': sheet2, '3': sheet3}[w]())
