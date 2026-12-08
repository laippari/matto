// Kudekirjasto sovelluksen muodossa. Tiedosto data/kuteet.json syntyy
// komennolla `npm run kuteet` (scripts/vie-kuteet.mjs).
import data from './data/kuteet.json';

export type Laji = 'trikoo' | 'ontelo' | 'punos' | 'poppana' | 'muu';

export type Kude = {
  id: string;
  /** tuotteen nimi */
  n: string;
  /** värin nimi */
  v?: string;
  /** kauppa */
  k: string;
  l: Laji;
  /** tuotesivu */
  u: string;
  /** hinta € */
  h?: number;
  /** myyntierä, esim. "1 kg" */
  e?: string;
  /** edustava väri */
  c: string;
  /** kudontasävyt osuuksineen; yksi sävy = yksivärinen */
  s: [string, number][];
  /** kirjavan kuteen värijakson keskipituus (cm) */
  r?: number;
  /** kuteen korkeus valmiissa matossa (mm) */
  mm: number;
  /** epätasaisuus 0..1: trikoo rypyttyy, ontelokude on tasaista */
  ep: number;
};

export const KUTEET = data.kuteet as unknown as Kude[];
export const KUDE = new Map(KUTEET.map((k) => [k.id, k]));
export const KAUPAT = data.kaupat as Record<string, string>;

export const LAJIT: { id: Laji; nimi: string }[] = [
  { id: 'trikoo', nimi: 'Trikoo' },
  { id: 'ontelo', nimi: 'Ontelo' },
  { id: 'punos', nimi: 'Punos' },
  { id: 'poppana', nimi: 'Poppana' },
  { id: 'muu', nimi: 'Muut' },
];

export const KUTEET_LAJEITTAIN = Object.fromEntries(
  LAJIT.map((l) => [l.id, KUTEET.filter((k) => k.l === l.id)]),
) as Record<Laji, Kude[]>;

export type Loimi = { id: string; nimi: string; c: string };

/** Kalalangan tavalliset värit. */
export const LOIMET: Loimi[] = [
  { id: 'valkaisematon', nimi: 'Valkaisematon', c: '#e4dac2' },
  { id: 'valkoinen', nimi: 'Valkoinen', c: '#f3f1ea' },
  { id: 'harmaa', nimi: 'Harmaa', c: '#8f8d88' },
  { id: 'musta', nimi: 'Musta', c: '#1b1a1a' },
  { id: 'ruskea', nimi: 'Ruskea', c: '#6a4a37' },
  { id: 'sininen', nimi: 'Sininen', c: '#2e4265' },
  { id: 'punainen', nimi: 'Punainen', c: '#a3322c' },
];
export const LOIMI = new Map(LOIMET.map((l) => [l.id, l]));

/** Ensimmäisen käynnistyksen matto: haetaan kirjastosta nimen perusteella. */
export function oletuskuteet(): string[] {
  const hae = (laji: Laji, tuote: RegExp, vari: RegExp) =>
    KUTEET.find((k) => k.l === laji && tuote.test(k.n) && vari.test(k.v ?? ''))?.id;
  const ehdokkaat = [
    hae('ontelo', /lilli/i, /^luonnonvalkoinen$/i),
    hae('ontelo', /lilli/i, /^farkunsininen$/i),
    hae('ontelo', /lilli/i, /^leijonankeltainen$/i),
  ].filter((x): x is string => !!x);
  return ehdokkaat.length >= 2 ? ehdokkaat : KUTEET.slice(0, 3).map((k) => k.id);
}

export const hexRgb = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
