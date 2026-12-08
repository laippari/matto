"""Yhteiset apuvälineet tuontiskripteille: kohtelias HTTP-haku välimuistilla
ja kudetietueen tietomalli."""

from __future__ import annotations

import hashlib
import re
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

import requests

JUURI = Path(__file__).resolve().parent.parent
VALIMUISTI = JUURI / ".valimuisti"

USER_AGENT = "matto-kudekirjasto/0.1 (henkilokohtainen suunnittelutyokalu)"


class Hakija:
    """HTTP-hakija, joka odottaa pyyntöjen välillä saman palvelimen kohdalla
    ja tallentaa vastaukset levylle, jotta kauppoja kuormitetaan mahdollisimman
    vähän. Välimuistin ikäraja annetaan tunteina."""

    def __init__(self, viive_s: float = 1.0, max_ika_h: float = 24 * 7, offline: bool = False):
        self.viive_s = viive_s
        self.max_ika_s = max_ika_h * 3600
        self.offline = offline
        self.istunto = requests.Session()
        self.istunto.headers["User-Agent"] = USER_AGENT
        self._viimeksi: dict[str, float] = {}
        self.haettu_verkosta = 0
        self.valimuistista = 0

    def _polku(self, url: str, laji: str) -> Path:
        h = hashlib.sha1(url.encode()).hexdigest()
        return VALIMUISTI / laji / h[:2] / h

    def _odota(self, url: str) -> None:
        isanta = urlparse(url).netloc
        edellinen = self._viimeksi.get(isanta)
        if edellinen is not None:
            odotus = self.viive_s - (time.monotonic() - edellinen)
            if odotus > 0:
                time.sleep(odotus)
        self._viimeksi[isanta] = time.monotonic()

    def hae_tavut(self, url: str, laji: str = "sivut", tallenna: bool = True) -> bytes:
        polku = self._polku(url, laji)
        if tallenna and polku.exists() and (self.offline or time.time() - polku.stat().st_mtime < self.max_ika_s):
            self.valimuistista += 1
            return polku.read_bytes()
        if self.offline:
            raise FileNotFoundError(f"ei välimuistissa (offline): {url}")
        viimeinen_virhe: Exception | None = None
        for yritys in range(3):
            self._odota(url)
            try:
                r = self.istunto.get(url, timeout=30)
                if r.status_code in (429, 500, 502, 503, 504):
                    raise requests.HTTPError(f"HTTP {r.status_code}")
                r.raise_for_status()
                if tallenna:
                    polku.parent.mkdir(parents=True, exist_ok=True)
                    polku.write_bytes(r.content)
                self.haettu_verkosta += 1
                return r.content
            except requests.RequestException as e:
                viimeinen_virhe = e
                time.sleep(2 ** (yritys + 1))
        raise RuntimeError(f"haku epäonnistui: {url}: {viimeinen_virhe}")

    def hae_teksti(self, url: str) -> str:
        return self.hae_tavut(url).decode("utf-8", errors="replace")


@dataclass
class Kuva:
    url: str
    tiedosto: str | None = None  # suhteellinen polku repon juuresta, kun ladattu


@dataclass
class Varisavy:
    hex: str
    osuus: float


@dataclass
class Kude:
    id: str
    kauppa: str
    nimi: str
    url: str
    tyyppi: str  # trikookude, ontelokude, poppanakude, punoskude, kude, kanttinauha, lanka, loimi
    tuote: str | None = None  # tuoteperheen nimi, jos tämä on sen värivaihtoehto
    vari: str | None = None
    hinta: float | None = None
    valuutta: str = "EUR"
    myyntiera: str | None = None
    paino_kg: float | None = None
    materiaali: str | None = None
    saatavilla: bool | None = None
    kategoriat: list[str] = field(default_factory=list)
    kuvaus: str | None = None
    kuvat: list[Kuva] = field(default_factory=list)
    paletti: list[Varisavy] = field(default_factory=list)
    # Monikude = pakkaus, jossa on useita erivärisiä kuteita (lajitelma, paali).
    # Pidetään kirjastossa tallessa, mutta suunnittelutyökalu ei tarjoa niitä.
    monikude: bool = False
    huomiot: list[str] = field(default_factory=list)
    haettu: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat(timespec="seconds"))

    def sanakirjaksi(self) -> dict:
        return asdict(self)


TYYPIT = [
    ("kanttinauha", "kanttinauha"),
    ("pirta", "tyovaline"),
    ("trikoo", "trikookude"),
    ("ontelo", "ontelokude"),
    ("loimi", "loimi"),  # ennen poppanaa: "poppanaloimi" on loimi
    ("kalalanka", "loimi"),
    ("poppana", "poppanakude"),
    ("punos", "punoskude"),
    ("kude", "kude"),
    ("lanka", "lanka"),
    ("naru", "lanka"),
    ("mop", "lanka"),
]


def paattele_tyyppi(*tekstit: str | None, oletus: str = "kude") -> str:
    yhdessa = " ".join(t for t in tekstit if t).lower()
    for avain, tyyppi in TYYPIT:
        if avain in yhdessa:
            return tyyppi
    return oletus


_PAINO = re.compile(r"(\d+(?:[.,]\d+)?)\s*(kg|g)\b", re.I)


def jasenna_paino_kg(teksti: str | None) -> float | None:
    """Poimii tekstistä ensimmäisen painon, esim. '4,16kg' -> 4.16, '500 g' -> 0.5."""
    if not teksti:
        return None
    m = _PAINO.search(teksti)
    if not m:
        return None
    arvo = float(m.group(1).replace(",", "."))
    return arvo / 1000 if m.group(2).lower() == "g" else arvo


def siisti(teksti: str | None) -> str | None:
    if teksti is None:
        return None
    t = re.sub(r"\s+", " ", teksti).strip()
    return t or None


_MONIKUDE_NIMI = re.compile(r"lajitelma|matonkudepaali|sävyisiä|sateenkaar|värejä|\d\s*vyyhtiä", re.I)
_MONIKUDE_KUVAUS = re.compile(r"värejä ei voi valita|värit vaihtelevat", re.I)


def on_monikude(kude: dict) -> bool:
    """Tunnistaa pakkaukset, joissa on useita erivärisiä kuteita."""
    if "Värilajitelmat" in (kude.get("kategoriat") or []):
        return True
    if _MONIKUDE_NIMI.search(kude.get("nimi") or ""):
        return True
    return bool(_MONIKUDE_KUVAUS.search(kude.get("kuvaus") or ""))
