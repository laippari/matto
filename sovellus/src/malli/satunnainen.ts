// Siemenellä toistettava satunnaisuus: sama siemen tuottaa aina saman maton.

export type Arpa = {
  /** tasajakautunut luku väliltä [0, 1) */
  (): number;
  vali(a: number, b: number): number;
  kokonais(a: number, b: number): number;
  valitse<T>(lista: readonly T[]): T;
  sekoita<T>(lista: readonly T[]): T[];
};

export function arpa(siemen: number): Arpa {
  let a = siemen >>> 0 || 0x9e3779b9;
  const f = (() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Arpa;
  f.vali = (x, y) => x + (y - x) * f();
  f.kokonais = (x, y) => Math.floor(f.vali(x, y + 1));
  f.valitse = (l) => l[Math.floor(f() * l.length)];
  f.sekoita = (l) => {
    const t = [...l];
    for (let i = t.length - 1; i > 0; i--) {
      const j = Math.floor(f() * (i + 1));
      [t[i], t[j]] = [t[j], t[i]];
    }
    return t;
  };
  return f;
}

/** Yhdistää luvut yhdeksi siemeneksi. */
export function sekoite(...luvut: number[]): number {
  let h = 0x811c9dc5;
  for (const n of luvut) {
    h ^= n >>> 0;
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
  }
  return (h ^ (h >>> 15)) >>> 0;
}
