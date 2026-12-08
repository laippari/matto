"""Lankakerän muoto käyttöliittymän kerille (src/ui/keramuoto.json).

Kerän langat ovat pallon leveyspiirejä kolmen eri akselin ympäri, suoraan
edestä katsottuna: pohjakierrokset koko pallon yli ja niiden päällä kaksi
vyötä eri suuntiin. Polut ovat SVG:n ellipsinkaaria (viewBox 0 0 48 48).

Aja: python3 scripts/keramuoto.py
"""
import json
import math
import pathlib

R, C = 24.0, 24.0

def akseli(atsimuutti, z):
    s = math.sqrt(1 - z * z)
    a = math.radians(atsimuutti)
    return (s * math.cos(a), s * math.sin(a), z)

def kanta(a):
    s = math.hypot(a[0], a[1])
    u = (a[1] / s, -a[0] / s, 0.0)
    v = (a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0])
    return u, v, s

def piste(a, t, f):
    u, v, _ = kanta(a)
    ct, st = math.cos(t), math.sin(t)
    p = [R * (ct * a[k] + st * (math.cos(f) * u[k] + math.sin(f) * v[k])) for k in range(3)]
    return (C + p[0], C - p[1])   # ruutukoordinaatit, y alaspäin

def n(x):
    return f'{x:.1f}'.rstrip('0').rstrip('.')

def kaari(a, t, alku, loppu):
    """Ellipsin kaari leveyspiiriä pitkin kulmasta alku kulmaan loppu (enintään puoli kierrosta)."""
    p0, p1 = piste(a, t, alku), piste(a, t, loppu)
    kx, ky = C + R * math.cos(t) * a[0], C - R * math.cos(t) * a[1]
    rx, ry = R * math.sin(t), R * math.sin(t) * abs(a[2])
    kierto = math.degrees(math.atan2(-a[0], -a[1]))  # pääakseli kohtisuorassa akselin kuvaa vastaan
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    cx, cy = kx - p0[0], ky - p0[1]
    suunta = 1 if dx * cy - dy * cx > 0 else 0
    return p0, f'A{n(rx)} {n(ry)} {n(kierto)} 0 {suunta} {n(p1[0])} {n(p1[1])}', p1

def nakyva(a, t):
    """Leveyspiirin näkyvän osan päätekulmat (None = koko piiri näkyy tai ei näy lainkaan)."""
    _, _, s = kanta(a)
    q = math.cos(t) * a[2] / (math.sin(t) * s)
    if q >= 1: return 'koko'
    if q <= -1: return None
    f1 = math.asin(q)
    return (math.pi - f1, 2 * math.pi + f1)   # näkyvä väli kulkee kulman 3π/2 kautta

def jakso(a, t, f0, f1, osia=4, eka=True):
    """Polku leveyspiiriä pitkin kulmasta f0 kulmaan f1 neljänä kaarena."""
    ulos = ''
    for i in range(osia):
        x0 = f0 + (f1 - f0) * i / osia
        x1 = f0 + (f1 - f0) * (i + 1) / osia
        p0, k, p1 = kaari(a, t, x0, x1)
        if i == 0 and eka: ulos += f'M{n(p0[0])} {n(p0[1])}'
        ulos += k
    return ulos

def viiva(a, tdeg):
    t = math.radians(tdeg)
    v = nakyva(a, t)
    if v is None: return ''
    if v == 'koko': return jakso(a, t, 0, 2 * math.pi)
    return jakso(a, t, v[0], v[1])

def vyo(a, t0deg, t1deg):
    """Kahden leveyspiirin välinen alue suljettuna polkuna."""
    t0, t1 = math.radians(t0deg), math.radians(t1deg)
    v0, v1 = nakyva(a, t0), nakyva(a, t1)
    assert v0 not in (None, 'koko') and v1 not in (None, 'koko')
    pa, pb = piste(a, t0, v0[0]), piste(a, t0, v0[1])
    pc, pd = piste(a, t1, v1[1]), piste(a, t1, v1[0])
    def reuna(p, q):  # pallon reunaa pitkin lyhyempää kautta
        cr = (p[0] - C) * (q[1] - C) - (p[1] - C) * (q[0] - C)
        return f'A24 24 0 0 {1 if cr > 0 else 0} {n(q[0])} {n(q[1])}'
    return jakso(a, t0, v0[0], v0[1]) + reuna(pb, pc) + jakso(a, t1, v1[1], v1[0], eka=False) + reuna(pd, pa) + 'Z'

def sarja(a, t0, t1, askel):
    ulos, t = [], t0
    while t <= t1 + 1e-6:
        ulos.append(viiva(a, t)); t += askel
    return ''.join(ulos)

A = akseli(118, 0.40)
B = akseli(28, 0.52)
Cc = akseli(-70, 0.34)
ulos = {
    # pohjakierrokset koko pallon yli: langan rajat ja joka toisen langan kiilto
    'a1': sarja(A, 12, 170, 11),
    'a2': sarja(A, 17.5, 170, 22),
    # päällimmäinen vyö toiseen suuntaan
    'bv': vyo(B, 60, 106),
    'b1': sarja(B, 60, 106, 9.2),
    'b2': sarja(B, 64.6, 104, 18.4),
    # pieni vyö kolmanteen suuntaan
    'cv': vyo(Cc, 30, 62),
    'c1': sarja(Cc, 30, 62, 8),
    'c2': sarja(Cc, 34, 60, 16),
}
kohde = pathlib.Path(__file__).resolve().parent.parent / 'src' / 'ui' / 'keramuoto.json'
kohde.write_text(json.dumps(ulos, indent=1) + '\n')
print(f'{kohde.name}: {sum(len(v) for v in ulos.values())} merkkiä')
