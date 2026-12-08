// Vie kudekirjastosta (../data/kudekirjasto.json) sovelluksen käyttämän tiiviin
// kudelistan tiedostoon src/data/kuteet.json.
//
// - Monikudepakkaukset, loimet, kanttinauhat ja poistuneet tuotteet jätetään pois.
// - Sama väri eri pakkauskoossa tai erässä yhdistetään yhdeksi keräksi.
// - Kuvan paletista päätellään, onko kude yksivärinen vai kirjava, ja
//   lasketaan kuteen edustava väri sekä kudonnassa käytettävät sävyt.
// - Kuteet järjestetään lajeittain värin mukaan hyllyä varten.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TÄMÄ = dirname(fileURLToPath(import.meta.url));
const KIRJASTO = resolve(TÄMÄ, '../../data/kudekirjasto.json');
const TULOS = resolve(TÄMÄ, '../src/data/kuteet.json');

// ---------------------------------------------------------------- värit

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbHex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

function rgbLab([r, g, b]) {
  const lin = (v) => ((v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
  const z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

function labRgb([L, a, b]) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const g = (t) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const [x, y, z] = [g(fx) * 0.95047, g(fy), g(fz) * 1.08883];
  const R = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const G = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const B = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  const enc = (v) => 255 * (v > 0.0031308 ? 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055 : 12.92 * v);
  return [enc(R), enc(G), enc(B)];
}

const dE = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

/** Ovatko kaksi paletin sävyä eri värejä, eivätkä saman värin valo- ja varjosävyjä? */
function eriVari(p, q) {
  const Cp = Math.hypot(p[1], p[2]), Cq = Math.hypot(q[1], q[2]);
  if (Cp > 14 && Cq > 14) {
    let kulma = Math.abs(Math.atan2(p[2], p[1]) - Math.atan2(q[2], q[1])) * (180 / Math.PI);
    if (kulma > 180) kulma = 360 - kulma;
    return kulma > 30 && Math.hypot(p[1] - q[1], p[2] - q[2]) > 18;
  }
  if (Math.max(Cp, Cq) < 20) return Math.abs(p[0] - q[0]) > 38;
  // toinen on värillinen, toinen neutraali: eri väri, jos neutraali on selvästi vaaleampi (valkoista seassa)
  const [varillinen, neutraali] = Cp > Cq ? [p, q] : [q, p];
  return neutraali[0] > varillinen[0] + 12 && neutraali[0] > 62;
}

/** Paletista kuteen väritiedot: { c: edustava väri, s: kudontasävyt, kirjava }. */
function varitiedot(paletti, nimi) {
  const p = paletti.map((v) => ({ lab: rgbLab(hexRgb(v.hex)), w: v.osuus }));
  const W = p.reduce((s, v) => s + v.w, 0) || 1;
  const ka = [0, 1, 2].map((i) => p.reduce((s, v) => s + v.lab[i] * v.w, 0) / W);
  const paa = [...p].sort((x, y) => y.w - x.w)[0];
  const poikkeavaa = p.filter((v) => eriVari(paa.lab, v.lab)).reduce((s, v) => s + v.w, 0) / W;
  const nimesta = /kirjava|raita|raidat|\bmix\b|meleerattu|tweed|huurteinen|retro|metsätähti|jäätikkö/i.test(nimi);
  const kirjava = p.length > 1 && (nimesta || poikkeavaa >= 0.22);

  if (!kirjava) {
    // Yksivärinen: paletin tummat sävyt ovat kuvan varjoja. Kuteen oma väri on
    // valoisan puolen sävy: vaaleuden mukaan järjestetyn paletin 70. prosenttipiste.
    const j = [...p].sort((x, y) => x.lab[0] - y.lab[0]);
    let kertyma = 0, vari = j[j.length - 1].lab;
    for (let i = 0; i < j.length; i++) {
      const seuraava = kertyma + j[i].w / W;
      if (seuraava >= 0.7) {
        // interpoloidaan edellisen ja tämän sävyn väliltä
        const ed = i > 0 ? j[i - 1].lab : j[i].lab;
        const t = j[i].w / W > 0 ? Math.min(1, Math.max(0, (0.7 - kertyma) / (j[i].w / W))) : 1;
        vari = ed.map((v, k) => v + (j[i].lab[k] - v) * (0.5 + 0.5 * t));
        break;
      }
      kertyma = seuraava;
    }
    // Valkoinen kude valkoisella taustalla jää kuvasta tunnistamatta: jos
    // valkoiseksi nimetty kude ei näytä valkoiselta, käytetään vakiosävyä.
    const C = Math.hypot(vari[1], vari[2]);
    if (/(^|\s)valkoinen/i.test(nimi) && (vari[0] < 90 || C > 8)) vari = rgbLab(hexRgb('#f1f0ec'));
    else if (/luonnonvalk|luon\.valk|maidonvalk|valkaisematon/i.test(nimi) && (vari[0] < 85 || C > 18)) vari = rgbLab(hexRgb('#ede7d8'));
    const hex = rgbHex(labRgb(vari));
    return { c: hex, s: [[hex, 1]], kirjava: false, lab: vari };
  }

  // Kirjava: enintään viisi suurinta sävyä osuuksineen.
  const s = [...p].sort((x, y) => y.w - x.w).slice(0, 5);
  const summa = s.reduce((t, v) => t + v.w, 0);
  const savyt = s.map((v) => [rgbHex(labRgb(v.lab)), Math.round((v.w / summa) * 100) / 100]);
  return { c: rgbHex(labRgb(ka)), s: savyt, kirjava: true, lab: ka };
}

/** Hyllyjärjestys: neutraalit, ruskeat, sitten sävyn mukaan; kirjavat viimeisinä. */
function jarjestysavain(t) {
  if (t.kirjava) return [10, -t.lab[0]];
  const [L, a, b] = t.lab;
  const C = Math.hypot(a, b);
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (C < 9) return [0, -L];
  if (h >= 30 && h <= 100 && C < (L > 60 ? 26 : 32)) return [1, -L];
  let lokero;
  if (h >= 78 && h < 108) lokero = 2; // keltainen
  else if (h >= 52 && h < 78) lokero = 3; // oranssi
  else if (h >= 18 && h < 52) lokero = 4; // punainen
  else if (h >= 340 || h < 18) lokero = 5; // pinkki
  else if (h >= 295 && h < 340) lokero = 6; // violetti
  else if (h >= 235 && h < 295) lokero = 7; // sininen
  else if (h >= 180 && h < 235) lokero = 8; // turkoosi
  else lokero = 9; // vihreä
  return [lokero, -L];
}

// ---------------------------------------------------------------- tuotteet

// [tunniste, laji, kuteen korkeus matossa (mm), epätasaisuus 0..1, näyttönimi, ryhmä]
// Ryhmä yhdistää saman värikartan tuotteet: niistä näytetään yksi kerä väriä kohti.
const TUOTTEET = [
  [/^venla\b/i, 'trikoo', 5, 0.6, 'Venla-trikookude', null],
  [/trikookude/i, 'trikoo', 5, 0.85, 'Trikookude', null],
  [/^lilli mix/i, 'ontelo', 5, 0.3, 'Lilli Mix -ontelokude', null],
  [/^lilli-ontelokude kimalteella/i, 'ontelo', 5, 0.3, 'Lilli-ontelokude kimalteella', null],
  [/^lilli-ontelokude, vyyhti/i, 'ontelo', 5, 0.3, 'Lilli-ontelokude', 'ontelo-a'],
  [/^eko-ontelokude/i, 'ontelo', 5, 0.35, 'Eko-ontelokude', 'ontelo-b'],
  [/^mini-ontelokude, vyyhti/i, 'ontelo', 4, 0.3, 'Mini-ontelokude', 'ontelo-c'],
  [/^lilli-ontelokude/i, 'ontelo', 5, 0.3, 'Lilli-ontelokude', 'ontelo-d'],
  [/^mini-ontelokude/i, 'ontelo', 4, 0.3, 'Mini-ontelokude', 'ontelo-e'],
  [/^essi-ontelokude/i, 'ontelo', 3, 0.3, 'Essi-ontelokude', 'ontelo-f'],
  [/esteri-ontelokude/i, 'ontelo', 4, 0.2, 'Esteri-ontelokude', null],
  [/paulina/i, 'punos', 6, 0.25, 'Paulina-punoskude', null],
  [/poppanakude/i, 'poppana', 3, 0.55, 'Poppanakude', null],
  [/frotee/i, 'muu', 6, 0.9, 'Frotee-pörrökude', null],
  [/chunkymop/i, 'muu', 6, 0.5, 'Chunkymop', null],
  [/minimop/i, 'muu', 3, 0.4, 'Minimop-lanka', null],
  [/muhku/i, 'muu', 6, 0.7, 'Muhku-villalanka', null],
  [/juuttinaru/i, 'muu', 3, 0.6, 'Juuttinaru', null],
  [/lp-mattolanka/i, 'muu', 4, 0.4, 'LP-mattolanka', null],
];

const KAUPAT = { satoor: 'Kudekauppa Satoor', lankava: 'Lankava', taito: 'Taito Shop' };

const isolla = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function varinimi(k) {
  if (k.kauppa === 'satoor') {
    const n = k.nimi
      .replace(/^venla\s+/i, '')
      .replace(/trikookude/i, '')
      .replace(/\d+(?:[.,]\d+)?\s*kg/i, '')
      .replace(/säkki/i, '')
      .replace(/ei vyyhdissä/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    return isolla(n.toLowerCase());
  }
  if (!k.vari) return null;
  return isolla(k.vari.replace(/^\s*\d+[A-Z]*\.?\s+/, '').replace(/\s*\(.*\)\s*$/, '').trim());
}

function myyntiera(k) {
  if (k.kauppa === 'satoor' && k.paino_kg) return `${String(k.paino_kg).replace('.', ',')} kg`;
  const m = (k.myyntiera || '').match(/(\d+(?:[.,–-]\d+)?)\s*(kg|g)\b/i);
  return m ? `${m[1].replace('.', ',')} ${m[2].toLowerCase()}` : null;
}

// ---------------------------------------------------------------- vienti

const kirjasto = JSON.parse(readFileSync(KIRJASTO, 'utf8'));
const ehdokkaat = [];

for (const k of kirjasto.kuteet) {
  if (k.monikude || k.saatavilla === false || !k.paletti?.length) continue;
  if (['loimi', 'kanttinauha', 'tyovaline'].includes(k.tyyppi)) continue;
  if (/poistu(u|nut) valikoimasta|odd lot/i.test(k.nimi)) continue;
  const perhe = k.tuote || k.nimi;
  const tuote = TUOTTEET.find(([re]) => re.test(perhe));
  if (!tuote) continue;
  const [, laji, mm, ep, nimi, ryhma] = tuote;
  const vn = varinimi(k);
  const vt = varitiedot(k.paletti, `${k.nimi} ${vn || ''}`);
  ehdokkaat.push({
    id: k.id, n: nimi, v: vn, k: k.kauppa, l: laji, u: k.url,
    h: k.hinta ?? null, e: myyntiera(k),
    c: vt.c, s: vt.s, ...(vt.kirjava ? { r: /raita|raidat|mix|meleerattu|tweed|huurteinen/i.test(`${k.nimi} ${vn}`) ? 1.6 : 7 } : {}),
    mm, ep,
    _lab: vt.lab, _kirjava: vt.kirjava, _ryhma: ryhma, _avain: (vn || '').toLowerCase(),
  });
}

// Yhdistetään sama väri: saman värikartan tuotteet (ryhmä) nimen perusteella,
// muut saman tuotteen erät nimen ja värieron perusteella.
const kerat = [];
const ryhmitetyt = new Map();
for (const e of ehdokkaat) {
  if (e._ryhma) {
    const avain = `${e.l}|${e._avain}`;
    const ed = ryhmitetyt.get(avain);
    if (!ed || e._ryhma < ed._ryhma) ryhmitetyt.set(avain, e);
    continue;
  }
  const sama = kerat.find((x) => x.k === e.k && x.n === e.n && x._avain === e._avain && x._kirjava === e._kirjava && dE(x._lab, e._lab) < 7);
  if (sama) {
    // edullisin erä jää näkyviin
    if (e.h != null && (sama.h == null || e.h < sama.h)) Object.assign(sama, { id: e.id, u: e.u, h: e.h, e: e.e });
    continue;
  }
  kerat.push(e);
}
kerat.push(...ryhmitetyt.values());

const LAJIT = ['trikoo', 'ontelo', 'punos', 'poppana', 'muu'];
kerat.sort((x, y) => {
  const lx = LAJIT.indexOf(x.l) - LAJIT.indexOf(y.l);
  if (lx) return lx;
  const [ax, bx] = jarjestysavain({ kirjava: x._kirjava, lab: x._lab });
  const [ay, by] = jarjestysavain({ kirjava: y._kirjava, lab: y._lab });
  return ax - ay || bx - by;
});

const tulos = {
  paivitetty: kirjasto.paivitetty,
  kaupat: KAUPAT,
  kuteet: kerat.map(({ _lab, _kirjava, _ryhma, _avain, ...k }) => {
    for (const a of Object.keys(k)) if (k[a] == null) delete k[a];
    return k;
  }),
};

mkdirSync(dirname(TULOS), { recursive: true });
writeFileSync(TULOS, JSON.stringify(tulos));
const lkm = Object.fromEntries(LAJIT.map((l) => [l, tulos.kuteet.filter((k) => k.l === l).length]));
console.log(`kuteet.json: ${tulos.kuteet.length} kerää`, lkm, `(${Math.round(JSON.stringify(tulos).length / 1024)} kt)`);
