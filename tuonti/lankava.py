"""Lankava (lankava.fi, Magento).

Kategoriasivuilta poimitaan tuotelinkit (kaikki mahtuvat yhdelle sivulle,
joten robots.txt:n kieltämiä kyselyparametreja ei tarvita). Värivaihtoehdot
ja niiden kuvat ja hinnat ovat tuotesivun lähdekoodissa Magenton
jsonConfig/jsonSwatchConfig-tiedoissa."""

from __future__ import annotations

import json

from bs4 import BeautifulSoup

from .yhteinen import Hakija, Kude, Kuva, jasenna_paino_kg, paattele_tyyppi, siisti

KAUPPA = "lankava"
POHJA = "https://www.lankava.fi/fi/langat/ontelokuteet-ja-matonkuteet/"
KATEGORIAT = {
    "matonkuteet": "Matonkuteet",
    "matonkudepaalit": "Matonkudepaalit",
    "ontelokuteet": "Ontelokuteet",
    "punoskuteet": "Punoskuteet",
}


def _etsi(o, avain):
    """Etsii sisäkkäisestä JSON-rakenteesta ensimmäisen sanakirjan, jossa on avain."""
    if isinstance(o, dict):
        if avain in o:
            return o
        for v in o.values():
            r = _etsi(v, avain)
            if r is not None:
                return r
    elif isinstance(o, list):
        for v in o:
            r = _etsi(v, avain)
            if r is not None:
                return r
    return None


def _magento_init(s: BeautifulSoup, avain: str):
    for sc in s.find_all("script", type="text/x-magento-init"):
        t = sc.string or ""
        if avain in t:
            try:
                r = _etsi(json.loads(t), avain)
            except json.JSONDecodeError:
                continue
            if r is not None:
                return r
    return None


def _ominaisuudet(s: BeautifulSoup) -> dict[str, str]:
    tulos = {}
    for tr in s.select("#product-attribute-specs-table tr"):
        th, td = tr.find("th"), tr.find("td")
        if th and td:
            tulos[siisti(th.get_text())] = siisti(td.get_text(" "))
    return tulos


def _galleria(s: BeautifulSoup) -> list[str]:
    g = _magento_init(s, "mage/gallery/gallery")
    data = (g or {}).get("mage/gallery/gallery", {}).get("data", [])
    return [d.get("full") or d.get("img") for d in data if d.get("type", "image") == "image"]


def _hinta(s: BeautifulSoup) -> float | None:
    el = s.select_one('[data-price-type="finalPrice"][data-price-amount]')
    if el:
        return float(el["data-price-amount"])
    m = s.find("meta", attrs={"property": "product:price:amount"})
    return float(m["content"]) if m and m.get("content") else None


def _tuotelinkit(s: BeautifulSoup) -> list[str]:
    linkit = []
    # vain pääsisällön tuotelistaus, ei sivupalkin suosituksia
    for a in s.select(".column.main .products.wrapper a.product-item-link, .column.main .product-items a.product-item-link"):
        h = a.get("href")
        if h and h not in linkit and "/ohje" not in h:
            linkit.append(h)
    return linkit


def hae(hakija: Hakija, loki=print) -> list[Kude]:
    tuotteet: dict[str, list[str]] = {}
    for polku, nimi in KATEGORIAT.items():
        s = BeautifulSoup(hakija.hae_teksti(POHJA + polku + "/"), "html.parser")
        linkit = _tuotelinkit(s)
        loki(f"  {KAUPPA}: {nimi}: {len(linkit)} tuotetta")
        for u in linkit:
            tuotteet.setdefault(u, []).append(nimi)

    kuteet: list[Kude] = []
    for url, kategoriat in tuotteet.items():
        try:
            s = BeautifulSoup(hakija.hae_teksti(url), "html.parser")
        except Exception as e:
            loki(f"  {KAUPPA}: ohitetaan {url}: {e}")
            continue
        h1 = s.select_one("h1 .base") or s.find("h1")
        nimi = siisti(h1.get_text()) if h1 else url
        omin = _ominaisuudet(s)
        kuv_el = s.select_one(".product.attribute.description .value") or s.select_one(".product.attribute.description")
        kuvaus = siisti(kuv_el.get_text(" ")) if kuv_el else None
        materiaali = omin.get("Materiaali")
        myyntiera = omin.get("Koko")
        tyyppi = paattele_tyyppi(nimi, oletus=paattele_tyyppi(" ".join(kategoriat)))
        slug = url.rstrip("/").rsplit("/", 1)[-1]
        perushinta = _hinta(s)
        huomiot = []
        if kuvaus and "satunnais" in kuvaus.lower():
            huomiot.append("Värit satunnaisia: lajitelman sisältö vaihtelee.")

        yhteiset = dict(
            kauppa=KAUPPA,
            url=url,
            tyyppi=tyyppi,
            materiaali=materiaali,
            myyntiera=myyntiera,
            paino_kg=jasenna_paino_kg(myyntiera) or jasenna_paino_kg(nimi),
            kategoriat=kategoriat,
            kuvaus=kuvaus,
        )

        cfg = _magento_init(s, "jsonConfig")
        if cfg:
            jc = cfg["jsonConfig"]
            hinnat = jc.get("optionPrices", {})
            kuvat = jc.get("images", {})
            varasto = jc.get("instock") or {}
            for attr in jc.get("attributes", {}).values():
                for opt in attr.get("options", []):
                    for pid in opt.get("products", []):
                        kk = [k.get("full") or k.get("img") for k in kuvat.get(pid, [])]
                        h = (hinnat.get(pid) or {}).get("finalPrice", {}).get("amount", perushinta)
                        kuteet.append(Kude(
                            id=f"{KAUPPA}-{slug}-{opt['id']}",
                            nimi=f"{nimi}, {opt['label']}",
                            tuote=nimi,
                            vari=opt["label"],
                            hinta=round(h, 2) if h is not None else None,
                            saatavilla=(varasto[pid].get("instock") if pid in varasto else None),
                            kuvat=[Kuva(k) for k in kk if k],
                            huomiot=list(huomiot),
                            **yhteiset,
                        ))
        else:
            kuteet.append(Kude(
                id=f"{KAUPPA}-{slug}",
                nimi=nimi,
                vari=omin.get("Väri"),
                hinta=perushinta,
                saatavilla=bool(s.select_one(".stock.available")) or None,
                kuvat=[Kuva(k) for k in _galleria(s) if k],
                huomiot=huomiot,
                **yhteiset,
            ))
    return kuteet
