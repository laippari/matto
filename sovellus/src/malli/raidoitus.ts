// Raidoitukset: valituista kuteista syntyy maton raitajärjestys.
//
// Jokainen tyyli on perinteinen tapa raidoittaa räsymatto. Siemen arpoo
// tyylin sisällä kuteiden roolit ja raitojen leveydet, joten sama tyyli
// tuottaa eri siemenillä eri mattoja.

import { arpa, type Arpa } from './satunnainen';

/** Raita: kuteen järjestysnumero valituissa kuteissa ja korkeus senttimetreinä. */
export type Raita = { k: number; cm: number };

export const TYYLIT = [
  'vaihtuva', // leveä pohjaraita ja toistuva korosteryhmä
  'paadyt', // yksivärinen keskusta, raidat päissä
  'tasa', // tasaraita
  'lohkot', // leveät värikentät
  'viiva', // ohuet viivat yksivärisellä pohjalla
  'kapeneva', // kapenevat ja levenevät raidat
  'liuku', // liukuva vaihto kuteesta toiseen
  'peili', // vapaa raitasarja keskeltä peilattuna
  'vuoro', // vuorokude: kude kerrallaan vaihtuva
  'seka', // sekaraita
] as const;
export type Tyyli = (typeof TYYLIT)[number];

type Tekija = (n: number, L: number, r: Arpa, jarj: number[]) => Raita[];

/** Arpoo k:n niin, ettei sama kude tule kahdesti peräkkäin. */
const seuraava = (r: Arpa, jarj: number[], edellinen: number) => {
  const muut = jarj.filter((k) => k !== edellinen);
  return r.valitse(muut.length ? muut : jarj);
};

/** Vapaa raitasarja: 3–7 eri levyistä raitaa, kaikki kuteet mukana. */
function raitasarja(n: number, r: Arpa, jarj: number[]): Raita[] {
  const b = r.valitse([1.5, 2, 2.5, 3]);
  const leveydet = [b, b, b * 2, b * 2, b * 4, b * 4, b * 6];
  const pituus = Math.min(7, n + r.kokonais(1, 3));
  const malli: Raita[] = [];
  let ed = -1;
  for (let i = 0; i < pituus; i++) {
    let k = i < n ? jarj[i] : seuraava(r, jarj, ed);
    if (k === ed) k = seuraava(r, jarj, ed);
    malli.push({ k, cm: r.valitse(leveydet) });
    ed = k;
  }
  return malli;
}

/**
 * Korosteryhmä: kapeita raitoja symmetrisesti keskiraidan ympärillä,
 * pohjaväriä ohuelti välissä. Esim. a–p–b–p–a.
 */
function korosteryhma(r: Arpa, paa: number, muut: number[], b: number): Raita[] {
  const keski = muut[0];
  const laita = muut[muut.length > 1 ? 1 : 0];
  const ryhma: Raita[] = [{ k: keski, cm: b * r.valitse([1, 2, 2, 3]) }];
  const kerroksia = r.valitse([0, 1, 1, 1, 2]);
  for (let i = 0; i < kerroksia; i++) {
    const k = i % 2 === 0 ? laita : keski;
    const cm = b * r.valitse([1, 1, 2]);
    const vali = b * r.valitse([0.5, 1, 1]);
    ryhma.unshift({ k, cm }, { k: paa, cm: vali });
    ryhma.push({ k: paa, cm: vali }, { k, cm });
  }
  return ryhma;
}

const summa = (raidat: Raita[]) => raidat.reduce((s, x) => s + x.cm, 0);

function toista(malli: Raita[], L: number): Raita[] {
  const tulos: Raita[] = [];
  for (let y = 0, i = 0; y < L; i++) {
    const x = malli[i % malli.length];
    tulos.push({ ...x });
    y += x.cm;
  }
  return tulos;
}

const TEKIJAT: Record<Tyyli, Tekija> = {
  vaihtuva(_n, L, r, jarj) {
    const paa = jarj[0];
    const muut = jarj.slice(1);
    const b = r.valitse([1, 1.5, 2, 2.5]);
    const pohja = b * r.valitse([4, 5, 6, 8, 10]);
    // kolmella kuteella joka toinen ryhmä voi olla eri värinen
    const ryhmat = [korosteryhma(r, paa, muut, b)];
    if (muut.length > 1 && r() < 0.6) ryhmat.push(korosteryhma(r, paa, [...muut].reverse(), b));
    const jakso = ryhmat.reduce((s, g) => s + summa(g) + pohja, 0) / ryhmat.length;
    // ryhmiä mahtuu kokonainen määrä, ja matto alkaa ja päättyy pohjaraitaan
    const lkm = Math.max(1, Math.round((L - pohja) / jakso));
    let ryhmia = 0;
    for (let i = 0; i < lkm; i++) ryhmia += summa(ryhmat[i % ryhmat.length]);
    const vali = Math.max(b, (L - ryhmia) / (lkm + 1));
    const tulos: Raita[] = [];
    for (let i = 0; i < lkm; i++) {
      tulos.push({ k: paa, cm: vali }, ...ryhmat[i % ryhmat.length].map((x) => ({ ...x })));
    }
    tulos.push({ k: paa, cm: vali });
    return tulos;
  },

  tasa(n, L, r, jarj) {
    const w = r.valitse([3, 4, 5, 6, 8, 10, 12]);
    let lkm = Math.max(2, Math.round(L / w));
    if (n === 2 && lkm % 2 === 0) lkm++; // samanvärinen raita molempiin päihin
    return Array.from({ length: lkm }, (_, i) => ({ k: jarj[i % n], cm: L / lkm }));
  },

  peili(n, L, r, jarj) {
    const puoli = toista(raitasarja(n, r, jarj), L / 2);
    const yli = summa(puoli) - L / 2;
    puoli[puoli.length - 1].cm -= yli;
    return [...puoli, ...[...puoli].reverse().map((x) => ({ ...x }))];
  },

  paadyt(_n, L, r, jarj) {
    const paa = jarj[0];
    const muut = jarj.slice(1);
    const a = muut[0];
    const b = muut[muut.length > 1 ? 1 : 0];
    // raitojen mitat seuraavat maton pituutta
    const f = Math.min(1.5, Math.max(0.55, L / 200));
    const kapea = r.valitse([1.5, 2, 2.5]) * f;
    const levea = r.valitse([5, 6, 8, 10]) * f;
    const reuna = r.valitse([4, 6, 8]) * f;
    const ryhmat: Raita[][] = [
      // leveä ja kapea
      [{ k: a, cm: levea }, { k: paa, cm: kapea }, { k: b, cm: kapea }],
      // kapea – leveä – kapea
      [{ k: a, cm: kapea }, { k: paa, cm: kapea }, { k: b, cm: levea }, { k: paa, cm: kapea }, { k: a, cm: kapea }],
      // pienenevät
      [{ k: a, cm: levea }, { k: paa, cm: kapea }, { k: b, cm: levea / 2 }, { k: paa, cm: kapea }, { k: a, cm: kapea }],
      // kolme samanlevyistä
      [{ k: a, cm: levea / 2 }, { k: paa, cm: kapea }, { k: b, cm: levea / 2 }, { k: paa, cm: kapea }, { k: a, cm: levea / 2 }],
    ];
    const ryhma = r.valitse(ryhmat);
    const paaty: Raita[] = [{ k: paa, cm: reuna }, ...ryhma];
    const p = summa(paaty);
    if (p * 2 > L * 0.7) return [{ k: paa, cm: L * 0.3 }, { k: a, cm: L * 0.4 }, { k: paa, cm: L * 0.3 }];
    const keski = L - 2 * p;
    const loppu = [...paaty].reverse().map((x) => ({ ...x }));
    if (keski > 90 && r() < 0.35) {
      // pieni raitaryhmä myös keskelle
      const k: Raita[] = [{ k: b, cm: kapea }, { k: paa, cm: kapea }, { k: a, cm: kapea * 2 }, { k: paa, cm: kapea }, { k: b, cm: kapea }];
      const sivu = (keski - summa(k)) / 2;
      return [...paaty, { k: paa, cm: sivu }, ...k, { k: paa, cm: sivu }, ...loppu];
    }
    return [...paaty, { k: paa, cm: keski }, ...loppu];
  },

  liuku(n, L, r, jarj) {
    const pisteet = n === 2 && r() < 0.5 ? [jarj[0], jarj[1], jarj[0]] : jarj;
    const lkm = Math.max(4, Math.round(L));
    const siirto = r();
    const tulos: Raita[] = [];
    for (let j = 0; j < lkm; j++) {
      const t = ((j + 0.5) / lkm) * (pisteet.length - 1);
      const i = Math.min(Math.floor(t), pisteet.length - 2);
      const f = Math.min(1, Math.max(0, (t - i - 0.1) / 0.8));
      const kynnys = (j * 0.6180339887 + siirto) % 1;
      tulos.push({ k: kynnys < f * f * (3 - 2 * f) ? pisteet[i + 1] : pisteet[i], cm: L / lkm });
    }
    return tulos;
  },

  kapeneva(n, L, r, jarj) {
    const pisteet = n === 2 && r() < 0.6 ? [jarj[0], jarj[1], jarj[0]] : jarj;
    const osa = L / (pisteet.length - 1);
    const s = Math.max(3, Math.min(7, Math.round(osa / r.valitse([10, 14, 18]))));
    const yksikko = osa / (s * (s + 1));
    const tulos: Raita[] = [];
    for (let i = 0; i < pisteet.length - 1; i++) {
      for (let j = 0; j < s; j++) {
        tulos.push({ k: pisteet[i], cm: (s - j) * yksikko });
        tulos.push({ k: pisteet[i + 1], cm: (j + 1) * yksikko });
      }
    }
    return tulos;
  },

  lohkot(n, L, r, jarj) {
    const erotin = n >= 3 ? jarj[n - 1] : -1;
    const varit = n >= 3 ? jarj.slice(0, n - 1) : jarj;
    let lkm = Math.max(varit.length, Math.min(6, Math.round(L / r.valitse([35, 45, 60]))));
    if (varit.length === 2 && lkm % 2 === 0) lkm++;
    const sep = erotin >= 0 ? r.valitse([1, 1.5, 2, 3]) : 0;
    const lohko = (L - sep * (lkm - 1)) / lkm;
    const tulos: Raita[] = [];
    for (let i = 0; i < lkm; i++) {
      tulos.push({ k: varit[i % varit.length], cm: lohko });
      if (i < lkm - 1 && erotin >= 0) tulos.push({ k: erotin, cm: sep });
    }
    return tulos;
  },

  viiva(_n, L, r, jarj) {
    const paa = jarj[0];
    const muut = jarj.slice(1);
    const lev = r.valitse([1, 1.5, 2, 3]);
    const kaksois = r() < 0.35;
    const viiva = kaksois ? lev * 2 + 1 : lev;
    const lkm = Math.max(1, Math.round(L / r.valitse([14, 18, 24, 30])) - 1);
    const vali = (L - lkm * viiva) / (lkm + 1);
    const tulos: Raita[] = [];
    for (let i = 0; i < lkm; i++) {
      const k = muut[i % muut.length];
      tulos.push({ k: paa, cm: vali }, { k, cm: lev });
      if (kaksois) tulos.push({ k: paa, cm: 1 }, { k, cm: lev });
    }
    tulos.push({ k: paa, cm: vali });
    return tulos;
  },

  vuoro(_n, L, r, jarj) {
    const pohja = jarj[0];
    const muut = jarj.slice(1);
    const kaista = r.valitse([6, 8, 10, 12]);
    const vali = r.valitse([6, 8, 12, 16]);
    const lkm = Math.max(1, Math.round((L - vali) / (kaista + vali)));
    const v = (L - lkm * kaista) / (lkm + 1);
    const tulos: Raita[] = [];
    for (let i = 0; i < lkm; i++) {
      tulos.push({ k: pohja, cm: v });
      // vuorokudekaista: joka toinen kude pohjaväriä, joka toinen korostetta
      const k = muut[i % muut.length];
      for (let j = 0; j < kaista * 2; j++) tulos.push({ k: j % 2 ? pohja : k, cm: 0.5 });
      // kaista päättyy korosteväriin, kuten alkaakin
      tulos.push({ k, cm: 0.5 });
    }
    tulos.push({ k: pohja, cm: v });
    return tulos;
  },

  seka(n, L, r, jarj) {
    const painot = jarj.map((_, i) => (i === 0 ? 2 : 1));
    const yht = painot.reduce((s, x) => s + x, 0);
    const tulos: Raita[] = [];
    let ed = -1;
    for (let y = 0; y < L; ) {
      let x = r() * yht;
      let k = jarj[n - 1];
      for (let i = 0; i < n; i++) {
        x -= painot[i];
        if (x < 0) {
          k = jarj[i];
          break;
        }
      }
      if (k === ed) k = seuraava(r, jarj, ed);
      const cm = r.valitse([0.5, 1, 1, 1.5, 2, 3]);
      tulos.push({ k, cm });
      y += cm;
      ed = k;
    }
    return tulos;
  },
};

/** Yhdistää vierekkäiset saman kuteen raidat ja sovittaa summan tasan pituuteen. */
function siisti(raidat: Raita[], L: number): Raita[] {
  const tulos: Raita[] = [];
  let y = 0;
  for (const x of raidat) {
    if (y >= L - 1e-6) break;
    const cm = Math.min(x.cm, L - y);
    if (cm <= 1e-6) continue;
    const ed = tulos[tulos.length - 1];
    if (ed && ed.k === x.k) ed.cm += cm;
    else tulos.push({ k: x.k, cm });
    y += cm;
  }
  if (y < L && tulos.length) tulos[tulos.length - 1].cm += L - y;
  return tulos;
}

/**
 * Raitajärjestys maton päästä päähän.
 * @param n valittujen kuteiden määrä
 * @param pituus raidoitettava pituus (cm)
 */
export function raidoita(tyyli: Tyyli, n: number, pituus: number, siemen: number): Raita[] {
  if (n <= 1) return [{ k: 0, cm: pituus }];
  const r = arpa(siemen);
  const jarj = r.sekoita(Array.from({ length: n }, (_, i) => i));
  return siisti(TEKIJAT[tyyli](n, pituus, r, jarj), pituus);
}
