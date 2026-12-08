"""Värijakauman poiminta kudekuvasta.

1. Kuva pienennetään ja tausta arvioidaan kuvan reunapikseleistä.
2. Taustan väriset pikselit poistetaan (CIELAB-etäisyys).
3. Jäljelle jääneet pikselit ryhmitellään k-means-menetelmällä Lab-avaruudessa.
4. Lähes samanväriset ryhmät yhdistetään ja pienet ryhmät pudotetaan pois.

Tulos on lista (hex, osuus), jota simulaattori käyttää kuteen värien
arpomiseen."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

# --- sRGB <-> CIELAB (D65) ---------------------------------------------------

_M = np.array([[0.4124564, 0.3575761, 0.1804375],
               [0.2126729, 0.7151522, 0.0721750],
               [0.0193339, 0.1191920, 0.9503041]])
_M_INV = np.linalg.inv(_M)
_VALKO = np.array([0.95047, 1.0, 1.08883])


def rgb_lab(rgb: np.ndarray) -> np.ndarray:
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    xyz = c @ _M.T / _VALKO
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def lab_rgb(lab: np.ndarray) -> np.ndarray:
    fy = (lab[..., 0] + 16) / 116
    fx = fy + lab[..., 1] / 500
    fz = fy - lab[..., 2] / 200
    f = np.stack([fx, fy, fz], -1)
    xyz = np.where(f ** 3 > 216 / 24389, f ** 3, (116 * f - 16) / (24389 / 27)) * _VALKO
    c = xyz @ _M_INV.T
    c = np.where(c > 0.0031308, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055, 12.92 * c)
    return np.clip(np.round(c * 255), 0, 255)


def _hex(rgb) -> str:
    return "#{:02x}{:02x}{:02x}".format(*(int(v) for v in rgb))


# --- ryhmittely ---------------------------------------------------------------

def _kmeans(x: np.ndarray, k: int, kierrokset: int = 20, siemen: int = 1) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(siemen)
    k = min(k, len(x))
    keskukset = [x[rng.integers(len(x))]]
    for _ in range(1, k):  # k-means++ -alustus
        d = np.min(((x[:, None, :] - np.array(keskukset)[None]) ** 2).sum(-1), axis=1)
        if d.sum() == 0:
            break
        keskukset.append(x[rng.choice(len(x), p=d / d.sum())])
    c = np.array(keskukset)
    for _ in range(kierrokset):
        nimio = np.argmin(((x[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
        uusi = np.array([x[nimio == i].mean(0) if np.any(nimio == i) else c[i] for i in range(len(c))])
        if np.allclose(uusi, c, atol=0.1):
            break
        c = uusi
    nimio = np.argmin(((x[:, None, :] - c[None]) ** 2).sum(-1), axis=1)
    return c, nimio


def _maski_tausta(lab: np.ndarray, kynnys: float = 14.0) -> np.ndarray:
    """Palauttaa totuusarvomaskin pikseleistä, jotka EIVÄT ole taustaa."""
    h, w, _ = lab.shape
    reuna = max(2, int(min(h, w) * 0.04))
    reunat = np.concatenate([lab[:reuna].reshape(-1, 3), lab[-reuna:].reshape(-1, 3),
                             lab[:, :reuna].reshape(-1, 3), lab[:, -reuna:].reshape(-1, 3)])
    # Reunassa voi olla useampi taustasävy (varjo, lattia): ryhmitellään ne
    taustat, nimio = _kmeans(reunat, 3)
    osuudet = np.bincount(nimio, minlength=len(taustat)) / len(nimio)
    taustat = taustat[osuudet > 0.15]
    d = np.min(np.linalg.norm(lab[..., None, :] - taustat[None, None], axis=-1), axis=-1)
    lahella = d <= kynnys
    # Taustaa on vain se taustan värinen alue, joka on yhteydessä kuvan
    # reunaan. Näin esim. valkoinen kude valkoisella pohjalla säilyy, kun sen
    # ympärillä on edes ohut varjo tai ääriviiva.
    tausta = np.zeros_like(lahella)
    tausta[0, :], tausta[-1, :], tausta[:, 0], tausta[:, -1] = lahella[0, :], lahella[-1, :], lahella[:, 0], lahella[:, -1]
    while True:
        kasvu = tausta.copy()
        kasvu[1:] |= tausta[:-1]
        kasvu[:-1] |= tausta[1:]
        kasvu[:, 1:] |= tausta[:, :-1]
        kasvu[:, :-1] |= tausta[:, 1:]
        kasvu &= lahella
        if (kasvu == tausta).all():
            break
        tausta = kasvu
    return ~tausta


def paletti(polku: str | Path, k: int = 6, yhdista_de: float = 10.0, min_osuus: float = 0.03,
            kaista: tuple[float, float] | None = None) -> list[dict]:
    """Kuvan väripaletti. `kaista` rajaa analyysin kohteen korkeuden osaan
    (0 = yläreuna, 1 = alareuna), esim. (0, 0.3) rullan etiketin yläpuolelle."""
    kuva = Image.open(polku)
    kuva = ImageOps.exif_transpose(kuva)
    if kuva.mode in ("RGBA", "LA", "P"):
        kuva = kuva.convert("RGBA")
        tausta = Image.new("RGBA", kuva.size, (255, 255, 255, 255))
        kuva = Image.alpha_composite(tausta, kuva)
    kuva = kuva.convert("RGB")
    kuva.thumbnail((160, 160))
    lab = rgb_lab(np.asarray(kuva, dtype=np.float64))

    maski = _maski_tausta(lab)
    if maski.mean() < 0.08:
        # Tausta ja kude ovat samaa sävyä (esim. valkoinen kude valkoisella
        # pohjalla): käytetään kuvan keskiosaa sellaisenaan.
        h, w, _ = lab.shape
        pikselit = lab[h // 4: 3 * h // 4, w // 4: 3 * w // 4].reshape(-1, 3)
    else:
        pikselit = lab[maski]
        if kaista is not None:
            # Kaista kohteen sisältä ilman taustamaskia, jotta myös taustan
            # värinen (valkoinen) kude tulee mukaan. Sivuilta jätetään reunat
            # pois, koska pyöreän rullan kulmissa näkyy taustaa.
            rivit = np.where(maski.any(axis=1))[0]
            sarakkeet = np.where(maski.any(axis=0))[0]
            y0, y1 = int(rivit[0]), int(rivit[-1]) + 1
            x0, x1 = int(sarakkeet[0]), int(sarakkeet[-1]) + 1
            a = y0 + int((y1 - y0) * kaista[0])
            b = max(a + 1, y0 + int((y1 - y0) * kaista[1]))
            xa = x0 + int((x1 - x0) * 0.22)
            xb = max(xa + 1, x1 - int((x1 - x0) * 0.22))
            rajattu = lab[a:b, xa:xb].reshape(-1, 3)
            if len(rajattu) >= 50:
                pikselit = rajattu

    keskukset, nimio = _kmeans(pikselit, k)
    maarat = np.bincount(nimio, minlength=len(keskukset)).astype(float)

    # yhdistetään lähekkäiset sävyt (painotettu keskiarvo)
    ryhmat = [(keskukset[i], maarat[i]) for i in range(len(keskukset)) if maarat[i] > 0]
    yhdistetty = True
    while yhdistetty and len(ryhmat) > 1:
        yhdistetty = False
        for i in range(len(ryhmat)):
            for j in range(i + 1, len(ryhmat)):
                if np.linalg.norm(ryhmat[i][0] - ryhmat[j][0]) < yhdista_de:
                    (ci, ni), (cj, nj) = ryhmat[i], ryhmat[j]
                    ryhmat[i] = ((ci * ni + cj * nj) / (ni + nj), ni + nj)
                    del ryhmat[j]
                    yhdistetty = True
                    break
            if yhdistetty:
                break

    yhteensa = sum(n for _, n in ryhmat)
    tulos = [(c, n / yhteensa) for c, n in ryhmat if n / yhteensa >= min_osuus]
    summa = sum(o for _, o in tulos)
    tulos.sort(key=lambda t: -t[1])
    return [{"hex": _hex(lab_rgb(c)), "osuus": round(o / summa, 3)} for c, o in tulos]


def _hex_lab(h: str) -> np.ndarray:
    return rgb_lab(np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64))


def poista_varit(paletti: list[dict], poistettavat: list[np.ndarray], kynnys_de: float = 9.0,
                 max_poisto: float = 0.45) -> list[dict]:
    """Poistaa paletista annettujen värien lähellä olevat sävyt. Jos poistettava
    osuus olisi yli `max_poisto`, kyseessä on todennäköisesti kuteen oma väri
    (esim. beige kude) ja paletti jätetään ennalleen."""
    lab = [_hex_lab(v["hex"]) for v in paletti]
    jaljella = [v for v, c in zip(paletti, lab) if all(np.linalg.norm(c - q) >= kynnys_de for q in poistettavat)]
    summa = sum(v["osuus"] for v in jaljella)
    if not jaljella or 1 - summa > max_poisto:
        return paletti
    return [{"hex": v["hex"], "osuus": round(v["osuus"] / summa, 3)} for v in jaljella]


def poista_pakkausvarit(paletit: list[list[dict]], kynnys_de: float = 9.0, yleisyys: float = 0.6
                        ) -> tuple[list[list[dict]], list[str]]:
    """Saman tuoteperheen värivaihtoehtojen kuvissa toistuva väri on lähes
    varmasti pakkauksen (etiketti, hylsy, teksti) eikä kuteen väri.

    Palauttaa siivotut paletit ja listan tunnistetuista pakkausväreistä."""
    n = len(paletit)
    if n < 4:
        return paletit, []
    labit = [[_hex_lab(v["hex"]) for v in p] for p in paletit]
    pakkaus: list[np.ndarray] = []
    for i, p in enumerate(labit):
        for c in p:
            if any(np.linalg.norm(c - q) < kynnys_de for q in pakkaus):
                continue
            esiintyy = sum(1 for j, muu in enumerate(labit) if j != i and any(np.linalg.norm(c - q) < kynnys_de for q in muu))
            if esiintyy / (n - 1) >= yleisyys:
                pakkaus.append(c)
    if not pakkaus:
        return paletit, []
    return [poista_varit(p, pakkaus, kynnys_de) for p in paletit], [_hex(lab_rgb(c)) for c in pakkaus]
