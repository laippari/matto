"""Kudekauppa Satoor (kudekauppa.fi, Finqu-alusta).

Kategoriasivut (?page=N) kertovat, mitkä tuotteet ovat kuteita tai loimia;
tuotesivun Open Graph -metatiedoista saadaan nimi, hinta, saatavuus ja kuva.
robots.txt kieltää polut /api/, /store/ ja /form/, joita ei käytetä."""

from __future__ import annotations

import re
from urllib.parse import urljoin

from bs4 import BeautifulSoup

from .yhteinen import Hakija, Kude, Kuva, jasenna_paino_kg, paattele_tyyppi, siisti

KAUPPA = "satoor"
POHJA = "https://www.kudekauppa.fi"

# Tuoteryhmät, joista kuteet ja loimet löytyvät (id -> oletustyyppi)
TUOTERYHMAT = {
    809413: "kude",  # Matonkuteet (yläkategoria)
    1846417: "trikookude",  # Rullalla olevat trikookuteet
    1846517: "trikookude",  # Yksiväriset trikookuteet
    1847275: "trikookude",  # Värilajitelmat
    1847509: "trikookude",  # Värjätyt trikookuteet
    933679: "trikookude",  # Kirjavat trikookuteet
    933359: "trikookude",  # Säkeittäin trikookuteet
    1845724: "trikookude",  # Paksut kuteet
    809418: "loimi",  # Loimet ja kalalangat
}

_TUOTE_ID = re.compile(r"^/tuote/(\d+)$")


def _kategorian_tuotteet(hakija: Hakija, ryhma: int) -> tuple[str, list[str]]:
    nimi = str(ryhma)
    idt: list[str] = []
    sivu = 1
    while sivu <= 50:
        url = f"{POHJA}/tuoteryhma/{ryhma}" + (f"?page={sivu}" if sivu > 1 else "")
        s = BeautifulSoup(hakija.hae_teksti(url), "html.parser")
        if sivu == 1:
            otsikko = s.find("h1")
            if otsikko:
                nimi = siisti(otsikko.get_text()) or nimi
        uudet = []
        for a in s.select("a[href]"):
            m = _TUOTE_ID.match(a["href"].replace(POHJA, ""))
            if m and m.group(1) not in idt and m.group(1) not in uudet:
                uudet.append(m.group(1))
        if not uudet:
            break
        idt.extend(uudet)
        if not s.select_one(f'a[href$="tuoteryhma/{ryhma}?page={sivu + 1}"]'):
            break
        sivu += 1
    return nimi, idt


def _meta(s: BeautifulSoup, nimi: str) -> str | None:
    t = s.find("meta", attrs={"property": nimi}) or s.find("meta", attrs={"name": nimi})
    return t.get("content") if t else None


def _lisatiedot(s: BeautifulSoup) -> dict[str, str]:
    """Tuotekuvauksen 'Lisätiedot'-osion avain: arvo -parit."""
    tulos: dict[str, str] = {}
    teksti = siisti(s.get_text(" ")) or ""
    for avain in ("Pituus", "Korkeus", "Leveys", "Paino"):
        m = re.search(rf"{avain}:\s*([\d.,]+\s*\w+)", teksti)
        if m:
            tulos[avain.lower()] = m.group(1)
    return tulos


def _kuvaus(s: BeautifulSoup) -> str | None:
    for valitsin in ("#product-description", ".product-description", "[itemprop=description]"):
        el = s.select_one(valitsin)
        if el:
            return siisti(el.get_text(" "))
    teksti = siisti(s.get_text(" ")) or ""
    m = re.search(r"Tuotekuvaus Lisätiedot Arvostelut (.*?)(?: Pituus:| Arvostelut \d| TUOTERYHMÄT)", teksti)
    return m.group(1).strip() if m else None


def _kuvat(s: BeautifulSoup, otsikko: str) -> list[str]:
    urlit: list[str] = []

    def lisaa(src: str | None) -> None:
        if not src or "finqu.com" not in src:
            return
        perus = src.split("?")[0]
        if perus not in urlit:
            urlit.append(perus)

    lisaa(_meta(s, "og:image"))
    for img in s.find_all("img"):
        if (img.get("alt") or "").strip() == otsikko:
            lisaa(img.get("src") or img.get("data-src"))
    return urlit


# Satoor myy jokaisen värin omana tuotteenaan; tunnetut tuoteperheet
# ryhmitellään, jotta pakkauksen (esim. Venla-rullan etiketin) värit
# voidaan tunnistaa ja poistaa paleteista.
TUOTEPERHEET = ("Venla",)


def _tuoteperhe(otsikko: str) -> str | None:
    for perhe in TUOTEPERHEET:
        if otsikko.lower().startswith(perhe.lower() + " "):
            return perhe
    return None


def hae(hakija: Hakija, loki=print) -> list[Kude]:
    kategoriat: dict[str, list[str]] = {}
    oletustyyppi: dict[str, str] = {}
    for ryhma, tyyppi in TUOTERYHMAT.items():
        nimi, idt = _kategorian_tuotteet(hakija, ryhma)
        loki(f"  {KAUPPA}: {nimi}: {len(idt)} tuotetta")
        for i in idt:
            kategoriat.setdefault(i, [])
            if nimi not in kategoriat[i]:
                kategoriat[i].append(nimi)
            if oletustyyppi.get(i) in (None, "kude"):
                oletustyyppi[i] = tyyppi

    kuteet: list[Kude] = []
    for n, tid in enumerate(sorted(kategoriat), 1):
        url = f"{POHJA}/tuote/{tid}"
        try:
            s = BeautifulSoup(hakija.hae_teksti(url), "html.parser")
        except Exception as e:  # yksittäinen virhe ei kaada koko tuontia
            loki(f"  {KAUPPA}: ohitetaan {url}: {e}")
            continue
        h1 = s.find("h1")
        otsikko = siisti(h1.get_text()) if h1 else None
        otsikko = otsikko or _meta(s, "og:title") or tid
        hinta = _meta(s, "product:price:amount") or _meta(s, "og:price:amount")
        lisa = _lisatiedot(s)
        kuvaus = _kuvaus(s)
        vari = siisti(_meta(s, "product:mfr_part_no")) or siisti(_meta(s, "og:title"))
        materiaali = None
        if kuvaus:
            m = re.search(r"materiaali\s*:?\s*([^.]+)", kuvaus, re.I)
            materiaali = siisti(m.group(1)) if m else None
        kuvat = _kuvat(s, otsikko)
        huomiot = []
        if any("ai-edited" in k for k in kuvat):
            huomiot.append("Tuotekuva on tekoälyllä muokattu: värisävy voi poiketa todellisesta.")
        if _tuoteperhe(otsikko) == "Venla":
            huomiot.append("Kuvassa voi näkyä rullan etiketti: paletissa voi olla etiketin värejä.")
        kude = Kude(
            id=f"{KAUPPA}-{tid}",
            kauppa=KAUPPA,
            nimi=otsikko,
            url=url,
            tyyppi=paattele_tyyppi(otsikko, kuvaus, oletus=oletustyyppi.get(tid, "kude")),
            tuote=_tuoteperhe(otsikko),
            vari=vari,
            hinta=float(hinta) if hinta else None,
            myyntiera=siisti(m.group(0)) if (m := re.search(r"\d+(?:[.,]\d+)?\s*kg", otsikko, re.I)) else None,
            paino_kg=jasenna_paino_kg(otsikko) or jasenna_paino_kg(lisa.get("paino")),
            materiaali=materiaali,
            saatavilla=(_meta(s, "product:availability") == "instock"),
            kategoriat=kategoriat[tid],
            kuvaus=kuvaus,
            kuvat=[Kuva(u) for u in kuvat],
            huomiot=huomiot,
        )
        kuteet.append(kude)
        if n % 25 == 0:
            loki(f"  {KAUPPA}: {n}/{len(kategoriat)} tuotesivua")
    return kuteet
