// Kudonta: raitajärjestyksestä kude kerrallaan laskettu matto.
//
// Tulos (Kudos) on kaksi pientä taulukkoa, joista varjostin piirtää maton:
//  - varit: jokaisen kuteen väri loimilangan välein (rivi = yksi kude)
//  - rivikartta: millimetri kerrallaan, mikä kude siinä kohdassa on
// Kuteen väri elää pituussuunnassa kuten oikeassa kuteessa: yksivärisessä
// sävy vaihtelee hieman, kirjavassa värit vaihtuvat jaksoittain, ja kude
// jatkuu reunalta takaisin seuraavalle riville.

import { hexRgb, type Kude } from '../kuteet';
import { raidoita, type Tyyli } from './raidoitus';
import { arpa, sekoite, type Arpa } from './satunnainen';

/** Loimilankojen väli: 2 lankaa/cm. */
export const LOIMIVALI_MM = 5;
/** Rivikartan tekstuurin leveys. */
export const KARTTA_LEVEYS = 1024;
/** Maton päissä on muutama kude ohutta lankaa (päärme). */
const PAARME_MM = 2;
const PAARME_RIVIT = 4;

export type Kudos = {
  /** cm */
  leveys: number;
  pituus: number;
  pituusMm: number;
  sarakkeet: number;
  rivit: number;
  /** rivit × sarakkeet × RGBA (sRGB) */
  varit: Uint8Array;
  /** millimetri kerrallaan: [rivi, alku mm, korkeus mm, epätasaisuus] */
  rivikartta: Float32Array;
  karttaKorkeus: number;
  /** kuteiden keskimääräinen epätasaisuus 0..1 */
  epatasaisuus: number;
};

export type Kudontaohje = {
  kuteet: Kude[];
  /** loimen väri (hex) */
  loimi: string;
  leveys: number;
  pituus: number;
  tyyli: Tyyli;
  siemen: number;
  /** sarakkeiden määrä; oletus = loimilankojen määrä. Pienoiskuviin riittää vähempi. */
  sarakkeet?: number;
};

type Rivi = { k: number; h: number };

type Kudetila = { r: Arpa; jaljella: number; vari: [number, number, number]; ed: number };

/** Aloittaa kuteen uuden värijakson (uusi kangaspala tai kirjavan kuteen seuraava väri). */
function uusiJakso(k: Kude, t: Kudetila) {
  let i = 0;
  if (k.s.length > 1) {
    const yht = k.s.reduce((s, x, j) => s + (j === t.ed ? 0 : x[1]), 0);
    let x = t.r() * yht;
    for (let j = 0; j < k.s.length; j++) {
      if (j === t.ed) continue;
      x -= k.s[j][1];
      i = j;
      if (x < 0) break;
    }
    t.jaljella = (k.r ?? 7) * t.r.vali(0.35, 1.65);
  } else {
    t.jaljella = t.r.vali(35, 150);
  }
  t.ed = i;
  const savy = 1 + (t.r() - 0.5) * 2 * (0.012 + 0.045 * k.ep);
  const [r, g, b] = hexRgb(k.s[i][0]);
  t.vari = [r * savy, g * savy, b * savy];
}

export function kudo(o: Kudontaohje): Kudos {
  const pituusMm = Math.max(60, Math.round(o.pituus * 10));
  const paarme = PAARME_MM * PAARME_RIVIT;
  const runko = pituusMm - 2 * paarme;
  const kuteet = o.kuteet.length ? o.kuteet : [];

  // 1. Raidat kuteiksi. Raidan loppukohta lasketaan aina maton alusta, jotta
  //    pyöristykset eivät kasaudu.
  const rivit: Rivi[] = [];
  for (let i = 0; i < PAARME_RIVIT; i++) rivit.push({ k: -1, h: PAARME_MM });
  if (kuteet.length) {
    const raidat = raidoita(o.tyyli, kuteet.length, runko / 10, o.siemen);
    let y = 0;
    let tavoite = 0;
    for (const raita of raidat) {
      tavoite += raita.cm * 10;
      const mm = kuteet[raita.k].mm;
      const lkm = Math.max(1, Math.round((tavoite - y) / mm));
      for (let i = 0; i < lkm && y < runko; i++) {
        rivit.push({ k: raita.k, h: mm });
        y += mm;
      }
    }
    // sovitetaan tasan runkoon
    while (y > runko) {
      const yli = y - runko;
      const viim = rivit[rivit.length - 1];
      if (viim.h - yli >= 2) {
        viim.h -= yli;
        y -= yli;
      } else {
        y -= viim.h;
        rivit.pop();
      }
    }
    if (y < runko) rivit[rivit.length - 1].h += runko - y;
  } else {
    for (let y = 0; y < runko; y += PAARME_MM) rivit.push({ k: -1, h: Math.min(PAARME_MM, runko - y) });
  }
  for (let i = 0; i < PAARME_RIVIT; i++) rivit.push({ k: -1, h: PAARME_MM });

  // 2. Rivikartta
  const karttaKorkeus = Math.ceil(pituusMm / KARTTA_LEVEYS);
  const rivikartta = new Float32Array(karttaKorkeus * KARTTA_LEVEYS * 4);
  let epSumma = 0;
  for (let i = 0, y = 0; i < rivit.length; i++) {
    const { k, h } = rivit[i];
    const ep = k < 0 ? 0.2 : kuteet[k].ep;
    epSumma += ep * h;
    for (let j = 0; j < h && y + j < pituusMm; j++) {
      const p = (y + j) * 4;
      rivikartta[p] = i;
      rivikartta[p + 1] = y;
      rivikartta[p + 2] = h;
      rivikartta[p + 3] = ep;
    }
    y += h;
  }

  // 3. Värit: kude kulkee rivin päästä päähän ja kääntyy reunassa takaisin.
  const sarakkeet = o.sarakkeet ?? Math.max(4, Math.round((o.leveys * 10) / LOIMIVALI_MM));
  const askel = ((o.leveys / sarakkeet) * 1.12) as number; // cm kudetta saraketta kohti
  const varit = new Uint8Array(rivit.length * sarakkeet * 4);
  const tilat: Kudetila[] = kuteet.map((_, i) => ({ r: arpa(sekoite(o.siemen, 77, i)), jaljella: 0, vari: [0, 0, 0], ed: -1 }));
  const rivisavy = arpa(sekoite(o.siemen, 1234));
  const [lr, lg, lb] = hexRgb(o.loimi);
  for (let i = 0; i < rivit.length; i++) {
    const { k } = rivit[i];
    const kaanto = i % 2 === 1;
    if (k < 0) {
      const s = 1.03 + (rivisavy() - 0.5) * 0.06;
      for (let c = 0; c < sarakkeet; c++) {
        const p = (i * sarakkeet + c) * 4;
        varit[p] = Math.min(255, lr * s + 6);
        varit[p + 1] = Math.min(255, lg * s + 6);
        varit[p + 2] = Math.min(255, lb * s + 6);
        varit[p + 3] = 255;
      }
      continue;
    }
    const kude = kuteet[k];
    const t = tilat[k];
    const s = 1 + (rivisavy() - 0.5) * 0.05 * (0.4 + kude.ep);
    for (let c = 0; c < sarakkeet; c++) {
      if (t.jaljella <= 0) uusiJakso(kude, t);
      t.jaljella -= askel;
      const p = (i * sarakkeet + (kaanto ? sarakkeet - 1 - c : c)) * 4;
      varit[p] = Math.min(255, t.vari[0] * s);
      varit[p + 1] = Math.min(255, t.vari[1] * s);
      varit[p + 2] = Math.min(255, t.vari[2] * s);
      varit[p + 3] = 255;
    }
  }

  return {
    leveys: o.leveys,
    pituus: pituusMm / 10,
    pituusMm,
    sarakkeet,
    rivit: rivit.length,
    varit,
    rivikartta,
    karttaKorkeus,
    epatasaisuus: epSumma / pituusMm,
  };
}

/** Piirtää kudoksen pienoiskuvaksi (yksi kuvapiste = usean kuteen keskiarvo). */
export function piirraPienoiskuva(ctx: CanvasRenderingContext2D, kudos: Kudos, w: number, h: number) {
  const kuva = ctx.createImageData(w, h);
  const { varit, sarakkeet, rivikartta, pituusMm } = kudos;
  const NAYTTEET = 4;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const c0 = Math.floor((px / w) * sarakkeet);
      const c1 = Math.max(c0 + 1, Math.floor(((px + 1) / w) * sarakkeet));
      let r = 0, g = 0, b = 0, n = 0;
      for (let s = 0; s < NAYTTEET; s++) {
        const mm = Math.min(pituusMm - 1, Math.floor(((py + (s + 0.5) / NAYTTEET) / h) * pituusMm));
        const rivi = rivikartta[mm * 4];
        for (let c = c0; c < c1; c++) {
          const p = (rivi * sarakkeet + c) * 4;
          r += varit[p];
          g += varit[p + 1];
          b += varit[p + 2];
          n++;
        }
      }
      const q = (py * w + px) * 4;
      kuva.data[q] = r / n;
      kuva.data[q + 1] = g / n;
      kuva.data[q + 2] = b / n;
      kuva.data[q + 3] = 255;
    }
  }
  ctx.putImageData(kuva, 0, 0);
}
