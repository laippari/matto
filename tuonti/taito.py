"""Taito Shop (taitoshop.fi, WooCommerce).

Käyttää WooCommercen julkista Store API -rajapintaa, joka palauttaa
tuotteet, värivaihtoehdot ja kuvat valmiiksi JSON-muodossa."""

from __future__ import annotations

import html
import json
import re

from .yhteinen import Hakija, Kude, Kuva, jasenna_paino_kg, paattele_tyyppi, siisti

KAUPPA = "taito"
API = "https://taitoshop.fi/wp-json/wc/store/v1/products"
HAKUSANAT = ["kude", "loimi", "poppana", "trikoo"]
# otetaan mukaan vain tuotteet, joiden nimessä on jokin näistä
NIMESSA = ("kude", "loimi", "poppana")


def _json(hakija: Hakija, url: str):
    return json.loads(hakija.hae_teksti(url))


def _teksti(html_teksti: str | None) -> str | None:
    if not html_teksti:
        return None
    return siisti(html.unescape(re.sub(r"<[^>]+>", " ", html_teksti)))


def _hinta(p: dict) -> float | None:
    pr = p.get("prices") or {}
    if not pr.get("price"):
        return None
    return int(pr["price"]) / (10 ** int(pr.get("currency_minor_unit", 2)))


def hae(hakija: Hakija, loki=print) -> list[Kude]:
    tuotteet: dict[int, dict] = {}
    for sana in HAKUSANAT:
        for p in _json(hakija, f"{API}?search={sana}&per_page=100"):
            nimi_pienin = p["name"].lower()
            if any(n in nimi_pienin for n in NIMESSA) and "pirta" not in nimi_pienin:
                tuotteet[p["id"]] = p
    loki(f"  {KAUPPA}: {len(tuotteet)} tuotetta")

    kuteet: list[Kude] = []
    for p in tuotteet.values():
        nimi = _teksti(p["name"])
        kuvaus = _teksti(p.get("short_description")) or _teksti(p.get("description"))
        materiaali = None
        if kuvaus and (m := re.search(r"materiaali\s+([^.]+)", kuvaus, re.I)):
            materiaali = siisti(m.group(1))
        yhteiset = dict(
            kauppa=KAUPPA,
            url=p["permalink"],
            tyyppi=paattele_tyyppi(nimi, kuvaus),
            materiaali=materiaali,
            kategoriat=[_teksti(c["name"]) for c in p.get("categories", [])],
            kuvaus=kuvaus,
        )
        variaatiot = p.get("variations") or []
        if not variaatiot:
            kuteet.append(Kude(
                id=f"{KAUPPA}-{p['id']}",
                nimi=nimi,
                hinta=_hinta(p),
                saatavilla=p.get("is_in_stock"),
                paino_kg=jasenna_paino_kg(nimi),
                kuvat=[Kuva(i["src"]) for i in p.get("images", [])],
                **yhteiset,
            ))
            continue
        for v in variaatiot:
            vp = _json(hakija, f"{API}/{v['id']}")
            ominaisuudet: dict[str, str] = {}
            # Store API antaa variaation ominaisuudet muodossa "Koko: 2 kg, Väri: musta"
            kuvausrivi = _teksti(vp.get("variation")) or ""
            for osa in kuvausrivi.split(","):
                if ":" in osa:
                    k, arvo = osa.split(":", 1)
                    ominaisuudet[k.strip()] = arvo.strip()
            koko = ominaisuudet.pop("Koko", None)
            vari = ", ".join(ominaisuudet.values()) or None
            kuteet.append(Kude(
                id=f"{KAUPPA}-{v['id']}",
                nimi=f"{nimi}, {kuvausrivi}" if kuvausrivi else nimi,
                tuote=nimi,
                vari=vari,
                myyntiera=koko,
                paino_kg=jasenna_paino_kg(koko),
                hinta=_hinta(vp),
                saatavilla=vp.get("is_in_stock"),
                kuvat=[Kuva(i["src"]) for i in vp.get("images", [])],
                **yhteiset,
            ))
    return kuteet
