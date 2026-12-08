// Sovelluksen tila: suunnitelma (tallentuu selaimeen) ja käyttöliittymän tila.

import { useSyncExternalStore } from 'react';
import { KUDE, LOIMI, oletuskuteet, type Laji } from './kuteet';
import { TYYLIT, type Tyyli } from './malli/raidoitus';
import { sekoite } from './malli/satunnainen';
import type { Nakyma } from './nakyma/kamera';

export const LEVEYS = { min: 40, max: 200, askel: 5 };
export const PITUUS = { min: 50, max: 600, askel: 5 };
export const KUTEITA_ENINTAAN = 6;

export type Suunnitelma = {
  /** cm */
  leveys: number;
  pituus: number;
  /** loimen värin tunniste */
  loimi: string;
  /** valitut kuteet */
  kuteet: string[];
  tyyli: Tyyli;
  /** nopanheittojen määrä: jokainen heitto arpoo raidoitukset uudelleen */
  kierros: number;
};

export type Paneeli = null | 'hylly' | 'koko' | 'loimi';

export type Tila = {
  s: Suunnitelma;
  paneeli: Paneeli;
  laji: Laji;
  nakyma: Nakyma;
  /** käyttäjä on kääntänyt kameraa itse */
  vapaa: boolean;
  /** false, jos laite ei pysty piirtämään 3D-näkymää */
  kolmiulotteinen: boolean;
  /** kasvaa aina, kun näkymä palautetaan kotiasentoon */
  kotiin: number;
  /** kude, jonka tiedot ovat esillä */
  kurkistus: string | null;
};

/** Raidoituksen siemen: riippuu tyylistä ja nopanheitosta. */
export const siemen = (tyyli: Tyyli, kierros: number) => sekoite(kierros + 1, TYYLIT.indexOf(tyyli) + 1);

const AVAIN = 'matto.suunnitelma.v1';

function oletus(): Suunnitelma {
  return { leveys: 80, pituus: 200, loimi: 'valkaisematon', kuteet: oletuskuteet(), tyyli: 'vaihtuva', kierros: 2 };
}

const pyorista = (x: unknown, r: { min: number; max: number; askel: number }, o: number) => {
  const n = typeof x === 'number' && isFinite(x) ? x : o;
  return Math.min(r.max, Math.max(r.min, Math.round(n / r.askel) * r.askel));
};

function lataa(): Suunnitelma {
  const o = oletus();
  try {
    const raaka = localStorage.getItem(AVAIN);
    if (!raaka) return o;
    const t = JSON.parse(raaka) as Partial<Suunnitelma>;
    return {
      leveys: pyorista(t.leveys, LEVEYS, o.leveys),
      pituus: pyorista(t.pituus, PITUUS, o.pituus),
      loimi: typeof t.loimi === 'string' && LOIMI.has(t.loimi) ? t.loimi : o.loimi,
      kuteet: Array.isArray(t.kuteet)
        ? [...new Set(t.kuteet.filter((id) => typeof id === 'string' && KUDE.has(id)))].slice(0, KUTEITA_ENINTAAN)
        : o.kuteet,
      tyyli: TYYLIT.includes(t.tyyli as Tyyli) ? (t.tyyli as Tyyli) : o.tyyli,
      kierros: typeof t.kierros === 'number' && isFinite(t.kierros) ? Math.abs(Math.floor(t.kierros)) % 1e6 : 0,
    };
  } catch {
    return o;
  }
}

let tila: Tila = {
  s: lataa(),
  paneeli: null,
  laji: 'ontelo',
  nakyma: 'kulma',
  vapaa: false,
  kolmiulotteinen: true,
  kotiin: 0,
  kurkistus: null,
};
tila.laji = KUDE.get(tila.s.kuteet[0] ?? '')?.l ?? 'ontelo';

const kuulijat = new Set<() => void>();
let tallennus = 0;

function aseta(muutos: Partial<Tila>) {
  const ed = tila;
  tila = { ...tila, ...muutos };
  if (tila.s !== ed.s) {
    clearTimeout(tallennus);
    tallennus = window.setTimeout(() => {
      try {
        localStorage.setItem(AVAIN, JSON.stringify(tila.s));
      } catch {
        // tallennus ei ole käytettävissä; suunnitelma säilyy vain tämän käynnin ajan
      }
    }, 250);
  }
  kuulijat.forEach((f) => f());
}

const suunnitelma = (m: Partial<Suunnitelma>) => aseta({ s: { ...tila.s, ...m } });

export function useTila<T>(valitse: (t: Tila) => T): T {
  return useSyncExternalStore(
    (f) => {
      kuulijat.add(f);
      return () => kuulijat.delete(f);
    },
    () => valitse(tila),
  );
}

export const nyt = () => tila;

export const toimet = {
  /** Lisää kuteen mattoon tai poistaa sen. Palauttaa false, jos matossa on jo enimmäismäärä. */
  vaihdaKude(id: string): boolean {
    const k = tila.s.kuteet;
    if (k.includes(id)) {
      suunnitelma({ kuteet: k.filter((x) => x !== id) });
      if (tila.kurkistus === id) aseta({ kurkistus: null });
      return true;
    }
    if (k.length >= KUTEITA_ENINTAAN) return false;
    suunnitelma({ kuteet: [...k, id] });
    return true;
  },
  poistaKude(id: string) {
    suunnitelma({ kuteet: tila.s.kuteet.filter((x) => x !== id) });
    if (tila.kurkistus === id) aseta({ kurkistus: null });
  },
  koko(m: { leveys?: number; pituus?: number }) {
    const leveys = pyorista(m.leveys ?? tila.s.leveys, LEVEYS, tila.s.leveys);
    const pituus = pyorista(m.pituus ?? tila.s.pituus, PITUUS, tila.s.pituus);
    if (leveys !== tila.s.leveys || pituus !== tila.s.pituus) suunnitelma({ leveys, pituus });
  },
  loimi(id: string) {
    if (LOIMI.has(id)) suunnitelma({ loimi: id });
  },
  tyyli(tyyli: Tyyli) {
    suunnitelma({ tyyli });
  },
  noppa() {
    suunnitelma({ kierros: tila.s.kierros + 1 });
  },
  paneeli(p: Paneeli) {
    aseta({ paneeli: tila.paneeli === p ? null : p, kurkistus: null });
  },
  sulje() {
    if (tila.paneeli || tila.kurkistus) aseta({ paneeli: null, kurkistus: null });
  },
  laji(laji: Laji) {
    aseta({ laji });
  },
  nakyma(nakyma: Nakyma) {
    aseta({ nakyma, vapaa: false, kotiin: tila.kotiin + 1 });
  },
  /** Napautus mattoon sulkee kevyet valinnat (kuteen tiedot, loimen värit). */
  napautus() {
    if (tila.kurkistus || tila.paneeli === 'loimi') aseta({ kurkistus: null, paneeli: tila.paneeli === 'loimi' ? null : tila.paneeli });
  },
  vapaa(vapaa: boolean) {
    if (tila.vapaa !== vapaa) aseta({ vapaa });
  },
  /** 3D-näkymää ei saatu käyntiin: matto näytetään tasokuvana. */
  ilman3d() {
    aseta({ kolmiulotteinen: false });
  },
  kurkista(id: string | null) {
    aseta({ kurkistus: tila.kurkistus === id ? null : id, paneeli: tila.paneeli === 'hylly' ? 'hylly' : null });
  },
};
