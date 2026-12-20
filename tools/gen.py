# つみきの もんだいを つくる： python tools/gen.py > data.js
# 高さの地図（はしらの高さ）を乱数で作り、決まった角度から見たときに
#   ・どのはしらも、いちばん上の面が 6わり以上 見える（＝上にいくつ積んであるか読める）
#   ・見えない積み木は、上の積み木を支えている積み木だけ
#   ・あいている ゆかに もし つみきが 1こ あったら、それが ちゃんと 見える
#     （うしろに ひくい つみきが かくれて いるかも？ と まよわない）
# になるものだけを残す。見えない積み木の数で むずかしさを そろえる。
import itertools, json, math, random, sys
import numpy as np
sys.stdout.reconfigure(encoding="utf-8", newline="\n")

YAW, PITCH = 38, 31  # app.js の VIEW と おなじ
V = (math.sin(math.radians(YAW)) * math.cos(math.radians(PITCH)), math.sin(math.radians(PITCH)), math.cos(math.radians(YAW)) * math.cos(math.radians(PITCH)))
N = 6  # 1面あたり N×N 点で しらべる


def hit(p, box):
    lo, hi = box; t0, t1 = 1e-6, 1e9
    for a in range(3):
        if abs(V[a]) < 1e-12:
            if p[a] < lo[a] or p[a] > hi[a]: return False
            continue
        u, w = (lo[a] - p[a]) / V[a], (hi[a] - p[a]) / V[a]
        if u > w: u, w = w, u
        t0, t1 = max(t0, u), min(t1, w)
        if t0 > t1: return False
    return True


def cubes(h):
    return [(i, k, j) for j, row in enumerate(h) for i, c in enumerate(row) for k in range(c)]


def faces(c, S):
    i, k, j = c; out = []
    e = [(.04 + .92 * (a + .5) / N) for a in range(N)]
    if (i, k + 1, j) not in S: out.append(('top', [(i + a, k + 1, j + b) for a in e for b in e]))
    if (i + 1, k, j) not in S: out.append(('right', [(i + 1, k + a, j + b) for a in e for b in e]))
    if (i, k, j + 1) not in S: out.append(('front', [(i + a, k + b, j + 1) for a in e for b in e]))
    return out


def look(h):
    cs = cubes(h); S = set(cs)
    lo = np.array(cs, float); hi = lo + 1; v = np.array(V)
    vis = {}
    for c in cs:
        fr = {}
        for name, pts in faces(c, S):
            p = np.array(pts)[:, None, :]  # 点 × はこ × 3
            with np.errstate(divide='ignore'):
                u, w = (lo[None] - p) / v, (hi[None] - p) / v
            t0 = np.maximum(np.minimum(u, w).max(2), 1e-6); t1 = np.maximum(u, w).min(2)
            blocked = (t0 < t1).any(1)
            fr[name] = float(1 - blocked.mean())
        vis[c] = fr
    return cs, vis


def ghosts(h):
    # かたちの なかの あいている マスに つみきを 1こ おいたら、上の面が どれだけ 見えるか
    occ = {(i, j) for j, row in enumerate(h) for i, c in enumerate(row) if c}
    W, D = len(h[0]), len(h)
    near = {(i, j) for j in range(D) for i in range(W)}  # かたちの なかの あき マス
    lo = np.array(cubes(h), float); hi = lo + 1; v = np.array(V)
    e = [(.04 + .92 * (a + .5) / N) for a in range(N)]
    out = {}
    for i, j in sorted(near - occ):
        p = np.array([(i + a, 1, j + b) for a in e for b in e])[:, None, :]
        with np.errstate(divide='ignore'):
            u, w = (lo[None] - p) / v, (hi[None] - p) / v
        t0 = np.maximum(np.minimum(u, w).max(2), 1e-6); t1 = np.maximum(u, w).min(2)
        out[(i, j)] = float(1 - (t0 < t1).any(1).mean())
    return out


GHOST = .5  # あいた マスの つみきは 上の面が 5わり以上 見えること


def connected(h):
    cells = [(i, j) for j, row in enumerate(h) for i, c in enumerate(row) if c]
    if not cells: return False
    seen, st = {cells[0]}, [cells[0]]
    while st:
        i, j = st.pop()
        for d in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (i + d[0], j + d[1])
            if n in cells and n not in seen: seen.add(n); st.append(n)
    return len(seen) == len(cells)


def trim(h):
    h = [r for r in h if any(r)]
    cols = [i for i in range(len(h[0])) if any(r[i] for r in h)]
    return [[r[i] for i in cols] for r in h]


def judge(h, H):
    if max(map(max, h)) != H or not connected(h): return None
    cs, vis = look(h)
    for j, row in enumerate(h):
        for i, c in enumerate(row):
            if c and vis[(i, c - 1, j)].get('top', 0) < .6: return None
    hidden = [c for c in cs if sum(vis[c].values()) == 0]
    # ほんの すこしだけ 見える つみきは まぎらわしいので さける
    if any(0 < sum(vis[c].values()) < .12 for c in cs): return None
    if any(g < GHOST for g in ghosts(h).values()): return None
    return {'h': h, 'n': len(cs), 'hid': [list(c) for c in hidden]}


def key(h):
    a = json.dumps(h); b = json.dumps([r[::-1] for r in h])
    return min(a, b)


LV = {
    'easy': dict(H=2, n=(3, 7), cells=(2, 5), grids=[(3, 1), (1, 3), (2, 2), (3, 2), (2, 3), (3, 3)], plan={3: 2, 4: 4, 5: 5, 6: 5, 7: 4}, all=1),
    'normal': dict(H=3, n=(6, 11), cells=(3, 6), grids=[(2, 2), (3, 2), (2, 3), (3, 3)], plan={6: 2, 7: 3, 8: 4, 9: 4, 10: 4, 11: 3}, all=1),
    'hard': dict(H=4, n=(9, 16), cells=(4, 8), grids=[(3, 2), (2, 3), (3, 3), (4, 2), (2, 4), (3, 4)], plan={10: 2, 11: 2, 12: 3, 13: 3, 14: 4, 15: 3, 16: 3}, tries=400000),
    # おに：4かいだてで とにかく おおい
    'oni': dict(H=4, n=(20, 30), cells=(7, 13), grids=[(4, 3), (3, 4), (4, 4), (5, 3), (3, 5)], plan={20: 1, 21: 2, 22: 2, 23: 2, 24: 2, 25: 2, 26: 2, 27: 2, 28: 2, 29: 2, 30: 1}, hid=(4, 9), tries=300000),
}


def candidates(L, rnd):
    if L.get('all'):
        for W, D in L['grids']:
            for t in itertools.product(range(L['H'] + 1), repeat=W * D):
                yield [list(t[j * W:(j + 1) * W]) for j in range(D)]
        return
    for _ in range(L['tries']):
        W, D = rnd.choice(L['grids'])
        h = []
        for j in range(D):
            back = (D - 1 - j) / max(1, D - 1); row = []
            for i in range(W):
                if rnd.random() < .18: row.append(0); continue
                row.append(min(L['H'], 1 + int(rnd.random() ** (1.3 - back * .8) * L['H'])))
            h.append(row)
        yield h


def make(name, rnd):
    L = LV[name]; pool = {}; seen = set()
    for h in candidates(L, rnd):
        if not any(map(any, h)): continue
        h = trim(h); n = sum(map(sum, h))
        if not (L['n'][0] <= n <= L['n'][1]): continue
        nc = sum(1 for r in h for c in r if c)
        if not (L['cells'][0] <= nc <= L['cells'][1]): continue
        k = key(h)
        if k in seen: continue
        seen.add(k)
        r = judge(h, L['H'])
        if r: pool[k] = r
    out = []
    for n, want in L['plan'].items():
        lo, hi = L.get('hid', (0, 99))
        c = [r for r in pool.values() if r['n'] == n and lo <= len(r['hid']) <= hi]
        rnd.shuffle(c)
        by = {}
        for r in c: by.setdefault(len(r['hid']), []).append(r)
        order = sorted(by, reverse=L['H'] > 2)
        if 'hid' in L: rnd.shuffle(order)
        got = []
        while len(got) < want and any(by.values()):
            for hid in order:
                if by[hid] and len(got) < want: got.append(by[hid].pop())
        if len(got) < want: print(f'// {name}: n={n} {len(got)}/{want}', file=sys.stderr)
        out += got
    out.sort(key=lambda r: (r['n'], len(r['hid'])))
    from collections import Counter
    print(f'// {name}: pool {len(pool)}', sorted(Counter((r["n"], len(r["hid"])) for r in pool.values()).items()), file=sys.stderr)
    return out


rnd = random.Random(20261218)
levels = {k: make(k, rnd) for k in LV}
print('// つみきの もんだい（tools/gen.py で つくりました）')
print('// h: うしろの れつから まえの れつへ、はしらの たかさ。n: ぜんぶの かず。hid: みえない つみき [よこ, だん, おく]')
print(f'export const VIEW = {{ yaw: {YAW}, pitch: {PITCH} }};')
print('export const LEVELS = {')
for k, qs in levels.items():
    print(f'  {k}: [')
    for q in qs:
        print('    ' + json.dumps(q, separators=(',', ':')) + ',')
    print('  ],')
print('};')
