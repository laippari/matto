"""Kudekirjaston rakentaja.

    python -m tuonti                      # kaikki kaupat
    python -m tuonti --kaupat lankava     # vain valitut kaupat
    python -m tuonti --offline            # vain välimuistista, ei verkkohakuja
    python -m tuonti --ei-kuvia           # ei kuvien latausta eikä värianalyysiä

Tulos: data/kudekirjasto.json. Kauppojen kuvat tallennetaan kansioon
data/kuvat/ (ei versionhallinnassa). Omat kuteet luetaan tiedostosta
data/omat_kuteet.json; niiden kuvat voivat olla paikallisia tiedostoja."""

from __future__ import annotations

import argparse
import io
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageOps

from . import lankava, satoor, taito, varit
from .yhteinen import JUURI, Hakija, on_monikude

KAUPAT = {
    "satoor": ("Kudekauppa Satoor", "https://www.kudekauppa.fi", satoor.hae),
    "lankava": ("Lankava", "https://www.lankava.fi", lankava.hae),
    "taito": ("Taito Shop", "https://taitoshop.fi", taito.hae),
}

KIRJASTO = JUURI / "data" / "kudekirjasto.json"
OMAT = JUURI / "data" / "omat_kuteet.json"
KORJAUKSET = JUURI / "data" / "korjaukset.json"
KUVAT = JUURI / "data" / "kuvat"


KUVAN_MAKSIMI = 800  # px; riittää värianalyysiin ja esikatseluun

# Tuoteperheet, joiden kuvissa on aina etiketti, vaikka sitä ei tunnistettaisi
# tilastollisesti (Satoorin Venla-rullien etiketin väri vaihtelee kuvittain).
ETIKETTIPERHEET = {("satoor", "Venla")}
ETIKETTIKAISTA = (0.06, 0.28)  # osuus kohteen korkeudesta, jossa kude näkyy


def _lataa_kuva(hakija: Hakija, kude_id: str, url: str) -> Path:
    """Lataa kuvan, pienentää sen ja tallentaa JPEG-muodossa data/kuvat/-kansioon."""
    polku = KUVAT / f"{kude_id}.jpg"
    if polku.exists():
        return polku
    if hakija.offline:
        raise FileNotFoundError(f"kuvaa ei ole ladattu (offline): {url}")
    kuva = Image.open(io.BytesIO(hakija.hae_tavut(url, laji="kuvat", tallenna=False)))
    kuva = ImageOps.exif_transpose(kuva)
    if kuva.mode in ("RGBA", "LA", "P"):
        kuva = kuva.convert("RGBA")
        pohja = Image.new("RGBA", kuva.size, (255, 255, 255, 255))
        kuva = Image.alpha_composite(pohja, kuva)
    kuva = kuva.convert("RGB")
    kuva.thumbnail((KUVAN_MAKSIMI, KUVAN_MAKSIMI))
    polku.parent.mkdir(parents=True, exist_ok=True)
    kuva.save(polku, "JPEG", quality=88)
    return polku


def _kasittele_kuvat(hakija: Hakija, kuteet: list[dict], loki) -> None:
    for n, k in enumerate(kuteet, 1):
        if not k["kuvat"]:
            if not k["paletti"]:
                k["huomiot"].append("Ei tuotekuvaa.")
            continue
        paa = k["kuvat"][0]
        try:
            if paa.get("tiedosto") and (JUURI / paa["tiedosto"]).exists():
                polku = JUURI / paa["tiedosto"]
            else:
                polku = _lataa_kuva(hakija, k["id"], paa["url"])
                paa["tiedosto"] = str(polku.relative_to(JUURI))
            k["paletti"] = varit.paletti(polku)
        except Exception as e:
            loki(f"  kuva epäonnistui ({k['id']}): {e}")
        if n % 50 == 0:
            loki(f"  kuvia käsitelty {n}/{len(kuteet)}")

    # Tuoteperheittäin: väri, joka toistuu kaikissa värivaihtoehdoissa, on
    # pakkauksen (esim. rullan paperietiketin) eikä kuteen väri. Sellaisen
    # perheen paletit lasketaan uudelleen pelkästä rullan yläosasta, jossa
    # kude näkyy etiketin yläpuolella.
    perheet: dict[tuple, list[dict]] = {}
    for k in kuteet:
        if k.get("tuote") and k["paletti"] and k["kuvat"] and k["kuvat"][0].get("tiedosto"):
            perheet.setdefault((k["kauppa"], k["tuote"]), []).append(k)
    kaupan_pakkaus: dict[str, list[str]] = {}
    for (kauppa, tuote), jasenet in perheet.items():
        # Sama kuva voi toistua (esim. eri myyntikoot): analysoidaan kukin kuva kerran
        kuvittain: dict[str, list[dict]] = {}
        for k in jasenet:
            kuvittain.setdefault(k["kuvat"][0]["url"] or k["id"], []).append(k)
        ryhmat = list(kuvittain.values())
        _, pakkaus = varit.poista_pakkausvarit([r[0]["paletti"] for r in ryhmat])
        if not pakkaus and (kauppa, tuote) not in ETIKETTIPERHEET:
            continue
        loki(f"  {tuote}: etiketti tunnistettu, paletit lasketaan rullan yläosasta")
        kaupan_pakkaus.setdefault(kauppa, []).extend(pakkaus)
        for ryhma in ryhmat:
            try:
                p = varit.paletti(JUURI / ryhma[0]["kuvat"][0]["tiedosto"], kaista=ETIKETTIKAISTA)
            except Exception as e:
                loki(f"  kuva epäonnistui ({ryhma[0]['id']}): {e}")
                continue
            for k in ryhma:
                k["paletti"] = p

    # Pienet perheet, joista etikettiä ei voi tunnistaa tilastollisesti: saman
    # kaupan muista perheistä tunnistetut pakkausvärit poistetaan paletista.
    kasitellyt = {avain for avain, jasenet in perheet.items()
                  if avain in ETIKETTIPERHEET or len({k["kuvat"][0]["url"] for k in jasenet}) >= 4}
    for kauppa, hexit in kaupan_pakkaus.items():
        labit = [varit._hex_lab(h) for h in hexit]
        for k in kuteet:
            if k["kauppa"] == kauppa and k.get("tuote") and k["paletti"] and (kauppa, k["tuote"]) not in kasitellyt:
                k["paletti"] = varit.poista_varit(k["paletti"], labit)


def _omat_kuteet() -> list[dict]:
    if not OMAT.exists():
        return []
    omat = json.loads(OMAT.read_text(encoding="utf-8"))
    tulos = []
    for o in omat:
        k = {"kauppa": "oma", "url": None, "tyyppi": "kude", "kategoriat": [], "kuvat": [],
             "paletti": [], "huomiot": [], **o}
        k["kuvat"] = [{"url": None, "tiedosto": kv} if isinstance(kv, str) else kv for kv in k["kuvat"]]
        tulos.append(k)
    return tulos


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="python -m tuonti", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--kaupat", default=",".join(KAUPAT), help="pilkuilla eroteltu lista: " + ", ".join(KAUPAT))
    p.add_argument("--offline", action="store_true", help="käytä vain välimuistia")
    p.add_argument("--ei-kuvia", action="store_true", help="älä lataa kuvia äläkä laske paletteja")
    p.add_argument("--viive", type=float, default=1.0, help="sekunteja pyyntöjen välillä (oletus 1.0)")
    p.add_argument("--max-ika-h", type=float, default=24 * 7, help="välimuistin ikäraja tunteina (oletus 168)")
    a = p.parse_args(argv)

    loki = lambda *x: print(*x, file=sys.stderr, flush=True)  # noqa: E731
    hakija = Hakija(viive_s=a.viive, max_ika_h=a.max_ika_h, offline=a.offline)

    vanha = json.loads(KIRJASTO.read_text(encoding="utf-8")) if KIRJASTO.exists() else {"kuteet": []}
    valitut = [k.strip() for k in a.kaupat.split(",") if k.strip()]
    tuntemattomat = [k for k in valitut if k not in KAUPAT]
    if tuntemattomat:
        p.error(f"tuntematon kauppa: {', '.join(tuntemattomat)}")

    kuteet: list[dict] = []
    tila: dict[str, str] = {}
    for avain in KAUPAT:
        vanhat = [k for k in vanha["kuteet"] if k["kauppa"] == avain]
        if avain not in valitut:
            kuteet.extend(vanhat)
            continue
        loki(f"{KAUPAT[avain][0]}:")
        try:
            uudet = [k.sanakirjaksi() for k in KAUPAT[avain][2](hakija, loki)]
            tila[avain] = f"ok, {len(uudet)} tuotetta"
        except Exception as e:
            loki(f"  VIRHE: {e} -> säilytetään edellisen tuonnin {len(vanhat)} tuotetta")
            tila[avain] = f"virhe: {e}"
            kuteet.extend(vanhat)
            continue
        if not a.ei_kuvia:
            _kasittele_kuvat(hakija, uudet, loki)
        kuteet.extend(uudet)

    omat = _omat_kuteet()
    if omat and not a.ei_kuvia:
        _kasittele_kuvat(hakija, omat, loki)
    kuteet.extend(omat)

    # Käsin tehdyt korjaukset (esim. paletti, jos automaattinen värianalyysi
    # meni pieleen) ohittavat tuodut tiedot.
    if KORJAUKSET.exists():
        korjaukset = json.loads(KORJAUKSET.read_text(encoding="utf-8"))
        tunnetut = {k["id"]: k for k in kuteet}
        for kid, muutokset in korjaukset.items():
            if kid.startswith("_"):
                continue
            if kid not in tunnetut:
                loki(f"  korjaus: tuntematon id {kid}")
                continue
            tunnetut[kid].update(muutokset)
            huomio = "Tietoja korjattu käsin (data/korjaukset.json)."
            if huomio not in tunnetut[kid].setdefault("huomiot", []):
                tunnetut[kid]["huomiot"].append(huomio)

    for k in kuteet:
        k["monikude"] = bool(k.get("monikude")) or on_monikude(k)

    kirjasto = {
        "paivitetty": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "kaupat": {k: {"nimi": v[0], "url": v[1]} for k, v in KAUPAT.items()},
        "tuonti": tila,
        "kuteet": sorted(kuteet, key=lambda k: (k["kauppa"], k["tyyppi"], k["nimi"])),
    }
    KIRJASTO.parent.mkdir(parents=True, exist_ok=True)
    KIRJASTO.write_text(json.dumps(kirjasto, ensure_ascii=False, indent=1), encoding="utf-8")

    yhteenveto = {}
    for k in kuteet:
        yhteenveto.setdefault(k["kauppa"], {}).setdefault(k["tyyppi"], 0)
        yhteenveto[k["kauppa"]][k["tyyppi"]] += 1
    loki(f"\nKirjoitettu {KIRJASTO.relative_to(JUURI)}: {len(kuteet)} kudetta/loimea, "
         f"joista {sum(1 for k in kuteet if k['monikude'])} monikudepakkausta")
    for kauppa, tyypit in yhteenveto.items():
        loki(f"  {kauppa}: " + ", ".join(f"{t} {n}" for t, n in sorted(tyypit.items())))
    loki(f"Verkosta {hakija.haettu_verkosta} hakua, välimuistista {hakija.valimuistista}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
