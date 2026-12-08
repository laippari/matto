// Kamera: mattoa kierretään sormella, lähennetään nipistämällä ja siirretään
// kahdella sormella. Liike on jousitettu, ja "koti" sovittaa maton aina
// käyttöliittymän vapaaksi jättämään alueeseen.

import * as THREE from 'three';

/** Käyttöliittymän peittämät reunat (CSS-pikseleinä). */
export type Reunat = { yla: number; ala: number; vasen: number; oikea: number };
export type Nakyma = 'kulma' | 'paalta';
/** Maton viemä tila (cm). */
export type Alue = { leveys: number; pituus: number; korkeus: number; hapsu: number };

type Asento = { x: number; z: number; kaanto: number; kallistus: number; d: number };

const KALLISTUS_MAX = 1.33;
const D_MIN = 11;
const LAVISTAJA_FOV = (40 * Math.PI) / 180;

/** Kriittisesti vaimennettu jousi. */
class Jousi {
  arvo: number;
  tavoite: number;
  nopeus = 0;
  constructor(a: number, private tarkkuus: number) {
    this.arvo = this.tavoite = a;
  }
  askel(dt: number, w: number): boolean {
    const d = this.arvo - this.tavoite;
    if (Math.abs(d) < this.tarkkuus && Math.abs(this.nopeus) < this.tarkkuus * 4) {
      this.arvo = this.tavoite;
      this.nopeus = 0;
      return false;
    }
    const c = this.nopeus + w * d;
    const e = Math.exp(-w * dt);
    this.arvo = this.tavoite + (d + c * dt) * e;
    this.nopeus = (this.nopeus - c * w * dt) * e;
    return true;
  }
  heti(a: number) {
    this.arvo = this.tavoite = a;
    this.nopeus = 0;
  }
}

const lahin = (kulma: number, nykyinen: number) => {
  const TAU = Math.PI * 2;
  let e = (kulma - nykyinen) % TAU;
  if (e > Math.PI) e -= TAU;
  if (e < -Math.PI) e += TAU;
  return nykyinen + e;
};
const rajaa = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export class Kamera {
  readonly kamera = new THREE.PerspectiveCamera(30, 1, 1, 6000);
  nakyma: Nakyma = 'kulma';
  /** Käyttäjä on siirtänyt kameraa itse. */
  vapaa = false;

  private apu = new THREE.PerspectiveCamera();
  private j = {
    x: new Jousi(0, 1e-3),
    z: new Jousi(0, 1e-3),
    kaanto: new Jousi(-0.5, 1e-5),
    kallistus: new Jousi(0.9, 1e-5),
    lnD: new Jousi(Math.log(400), 1e-5),
    ox: new Jousi(0, 0.02),
    oy: new Jousi(0, 0.02),
  };
  private kireys = 8;
  private W = 1;
  private H = 1;
  private reunat: Reunat = { yla: 0, ala: 0, vasen: 0, oikea: 0 };
  private alue: Alue = { leveys: 80, pituus: 200, korkeus: 0.6, hapsu: 6.5 };
  private kotiD = 400;
  private valmis = false;

  // eleet
  private osoittimet = new Map<number, { x: number; y: number }>();
  private ele: 'kierto' | 'siirto' | 'nipistys' | null = null;
  private ed = { x: 0, y: 0, vali: 1, kulma: 0, t: 0 };
  private kierto = { summa: 0, paalla: false };
  private vauhti = { k: 0, t: 0 };
  private napautus = { x: 0, y: 0, t: 0, liike: 0, alku: 0 };
  private v3 = new THREE.Vector3();
  private irrota: (() => void)[] = [];

  private pyyda: () => void;
  private kunVapaa?: (vapaa: boolean) => void;
  private kunNapautus?: () => void;
  /** Vähennetty liike: kamera siirtyy kotiin ilman liukumaa. */
  private rauhallinen: boolean;

  constructor(
    private el: HTMLElement,
    valinnat: { pyyda: () => void; vapaa?: (vapaa: boolean) => void; napautus?: () => void; rauhallinen?: boolean },
  ) {
    this.pyyda = valinnat.pyyda;
    this.kunVapaa = valinnat.vapaa;
    this.kunNapautus = valinnat.napautus;
    this.rauhallinen = !!valinnat.rauhallinen;
    const kuuntele = <K extends keyof HTMLElementEventMap>(
      nimi: K,
      f: (e: HTMLElementEventMap[K]) => void,
      valinnat?: AddEventListenerOptions,
    ) => {
      el.addEventListener(nimi, f, valinnat);
      this.irrota.push(() => el.removeEventListener(nimi, f, valinnat));
    };
    kuuntele('pointerdown', this.alas);
    kuuntele('pointermove', this.liike);
    kuuntele('pointerup', this.ylos);
    kuuntele('pointercancel', this.ylos);
    kuuntele('wheel', this.rulla, { passive: false });
    kuuntele('keydown', this.nappain);
    kuuntele('contextmenu', (e) => e.preventDefault());
  }

  tuhoa() {
    this.irrota.forEach((f) => f());
  }

  // ---------------------------------------------------------------- tila

  asetaKoko(W: number, H: number) {
    this.W = Math.max(1, W);
    this.H = Math.max(1, H);
    const k = this.kamera;
    k.aspect = this.W / this.H;
    k.fov = (2 * Math.atan((Math.tan(LAVISTAJA_FOV / 2) * this.H) / Math.hypot(this.W, this.H)) * 180) / Math.PI;
    this.siirtymat(true);
    if (!this.vapaa || !this.valmis) this.koti(true);
    this.pyyda();
  }

  asetaReunat(r: Reunat, heti = false) {
    const s = this.reunat;
    if (s.yla === r.yla && s.ala === r.ala && s.vasen === r.vasen && s.oikea === r.oikea) return;
    this.reunat = { ...r };
    this.siirtymat(heti || !this.valmis);
    if (!this.vapaa) this.koti(heti || !this.valmis);
    else this.kireys = 9;
    this.pyyda();
  }

  asetaAlue(a: Alue, heti = false) {
    const s = this.alue;
    if (s.leveys === a.leveys && s.pituus === a.pituus && s.hapsu === a.hapsu) return;
    this.alue = { ...a };
    this.asetaVapaa(false);
    this.koti(heti || !this.valmis);
  }

  asetaNakyma(n: Nakyma, heti = false) {
    this.nakyma = n;
    this.asetaVapaa(false);
    this.koti(heti);
  }

  /** Alkuasento: matto asettuu paikalleen pienellä liikkeellä. */
  esittele() {
    this.koti(true);
    this.valmis = true;
    if (this.rauhallinen) return;
    this.j.kaanto.arvo -= 0.5;
    this.j.kallistus.arvo = Math.max(0, this.j.kallistus.arvo - 0.28);
    this.j.lnD.arvo += 0.16;
    this.kireys = 3.2;
    this.pyyda();
  }

  private asetaVapaa(v: boolean) {
    if (this.vapaa === v) return;
    this.vapaa = v;
    this.kunVapaa?.(v);
  }

  /** Kuvan keskipiste siirtyy vapaan alueen keskelle. */
  private siirtymat(heti: boolean) {
    const { yla, ala, vasen, oikea } = this.reunat;
    const ox = (oikea - vasen) / 2;
    const oy = (ala - yla) / 2;
    if (heti) {
      this.j.ox.heti(ox);
      this.j.oy.heti(oy);
    } else {
      this.j.ox.tavoite = ox;
      this.j.oy.tavoite = oy;
    }
  }

  // ---------------------------------------------------------------- koti

  private vapaaAlue() {
    const { yla, ala, vasen, oikea } = this.reunat;
    const vara = Math.min(22, this.W * 0.045);
    return {
      w: Math.max(40, this.W - vasen - oikea - 2 * vara),
      h: Math.max(40, this.H - yla - ala - 2 * vara),
    };
  }

  private asetaApu(a: Asento) {
    const k = this.apu;
    k.fov = this.kamera.fov;
    k.aspect = this.kamera.aspect;
    k.near = 1;
    k.far = 100000;
    k.setViewOffset(this.W, this.H, this.j.ox.tavoite, this.j.oy.tavoite, this.W, this.H);
    this.asemoi(k, a);
    k.updateMatrixWorld(true);
  }

  private asemoi(k: THREE.PerspectiveCamera, a: Asento) {
    const s = Math.sin(a.kallistus);
    k.position.set(a.x + a.d * s * Math.sin(a.kaanto), a.d * Math.cos(a.kallistus), a.z + a.d * s * Math.cos(a.kaanto));
    k.rotation.set(a.kallistus - Math.PI / 2, a.kaanto, 0, 'YXZ');
  }

  /** Maton rajat ruudulla (px) annetussa asennossa. */
  private rajat(a: Asento) {
    this.asetaApu(a);
    const { leveys, pituus, korkeus, hapsu } = this.alue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const v = this.v3.set(
        (i & 1 ? 0.5 : -0.5) * (leveys + 2),
        i & 4 ? korkeus : 0,
        (i & 2 ? 0.5 : -0.5) * (pituus + 2 * hapsu),
      );
      v.applyMatrix4(this.apu.matrixWorldInverse);
      if (v.z > -1) return null;
      v.applyMatrix4(this.apu.projectionMatrix);
      const px = (v.x * 0.5 + 0.5) * this.W;
      const py = (0.5 - v.y * 0.5) * this.H;
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
    }
    return { x0, x1, y0, y1 };
  }

  /** Lattian piste ruudun pisteessä (px) annetussa asennossa. */
  private lattiapiste(px: number, py: number, a: Asento) {
    this.asetaApu(a);
    const v = this.v3.set((px / this.W) * 2 - 1, 1 - (py / this.H) * 2, 0.5).unproject(this.apu);
    const o = this.apu.position;
    const dx = v.x - o.x;
    const dz = v.z - o.z;
    // horisontin yläpuolelle osoittava säde osuu "kauas"
    const dy = Math.min(v.y - o.y, -0.06 * Math.hypot(dx, dz, v.y - o.y));
    const t = -o.y / dy;
    return { x: o.x + dx * t, z: o.z + dz * t };
  }

  private sovita(kaanto: number, kallistus: number): Asento {
    const v = this.vapaaAlue();
    const a: Asento = { x: 0, z: 0, kaanto, kallistus, d: 400 };
    for (let k = 0; k < 4; k++) {
      let lo = Math.log(6);
      let hi = Math.log(40000);
      for (let i = 0; i < 26; i++) {
        const mid = (lo + hi) / 2;
        a.d = Math.exp(mid);
        const b = this.rajat(a);
        if (b && b.x1 - b.x0 <= v.w && b.y1 - b.y0 <= v.h) hi = mid;
        else lo = mid;
      }
      a.d = Math.exp(hi);
      const b = this.rajat(a);
      if (!b) break;
      const g = this.lattiapiste((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, a);
      a.x = g.x;
      a.z = g.z;
    }
    return a;
  }

  /**
   * Kotiasento. Vinossa näkymässä kokeillaan muutamaa kulmaa ja valitaan
   * vinoin, jossa matto näkyy vielä lähes yhtä suurena kuin parhaassa.
   */
  private kotiasento(): Asento {
    const ehdokkaat: [number, number][] =
      this.nakyma === 'paalta'
        ? [[0, 0]]
        : [[-0.54, 0.98], [-0.46, 0.9], [-0.38, 0.8], [-0.3, 0.7], [-0.23, 0.6]];
    const kaikki: Asento[] = [];
    for (const perus of [0, Math.PI / 2]) {
      for (const [k, t] of ehdokkaat) kaikki.push(this.sovita(perus + k, t));
    }
    const lahin_d = Math.min(...kaikki.map((a) => a.d));
    // pystyasento voittaa tasatilanteessa
    const raja = this.nakyma === 'paalta' ? 1.04 : 1.2;
    return kaikki.find((a) => a.d <= lahin_d * raja) ?? kaikki[0];
  }

  koti(heti = false) {
    const a = this.kotiasento();
    this.kotiD = a.d;
    const j = this.j;
    j.x.tavoite = a.x;
    j.z.tavoite = a.z;
    j.kaanto.tavoite = lahin(a.kaanto, j.kaanto.arvo);
    j.kallistus.tavoite = a.kallistus;
    j.lnD.tavoite = Math.log(a.d);
    this.kireys = 7.5;
    if (heti || this.rauhallinen) {
      for (const s of Object.values(j)) s.heti(s.tavoite);
    }
    this.pyyda();
  }

  /** Hyppää suoraan annettuun asentoon (testausta varten). */
  aseta(a: Partial<Asento>) {
    const j = this.j;
    if (a.x !== undefined) j.x.heti(a.x);
    if (a.z !== undefined) j.z.heti(a.z);
    if (a.kaanto !== undefined) j.kaanto.heti(a.kaanto);
    if (a.kallistus !== undefined) j.kallistus.heti(a.kallistus);
    if (a.d !== undefined) j.lnD.heti(Math.log(a.d));
    this.asetaVapaa(true);
    this.pyyda();
  }

  // ---------------------------------------------------------------- kehys

  /** Edistää jousia. Palauttaa true, jos liike jatkuu. */
  askel(dt: number): boolean {
    let liikkuu = false;
    for (const s of Object.values(this.j)) liikkuu = s.askel(dt, this.kireys) || liikkuu;
    const j = this.j;
    const d = Math.exp(j.lnD.arvo);
    const k = this.kamera;
    this.asemoi(k, { x: j.x.arvo, z: j.z.arvo, kaanto: j.kaanto.arvo, kallistus: j.kallistus.arvo, d });
    k.near = Math.max(0.4, d * 0.04);
    k.far = d * 3 + 2600;
    k.setViewOffset(this.W, this.H, j.ox.arvo, j.oy.arvo, this.W, this.H);
    return liikkuu;
  }

  // ---------------------------------------------------------------- eleet

  private tavoite(): Asento {
    const j = this.j;
    return {
      x: j.x.tavoite,
      z: j.z.tavoite,
      kaanto: j.kaanto.tavoite,
      kallistus: j.kallistus.tavoite,
      d: Math.exp(j.lnD.tavoite),
    };
  }

  private paikka(e: { clientX: number; clientY: number }) {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private kayttaja() {
    this.kireys = 26;
    this.asetaVapaa(true);
    this.pyyda();
  }

  private rajaaKohde() {
    const { leveys, pituus } = this.alue;
    this.j.x.tavoite = rajaa(this.j.x.tavoite, -leveys / 2 - 25, leveys / 2 + 25);
    this.j.z.tavoite = rajaa(this.j.z.tavoite, -pituus / 2 - 25, pituus / 2 + 25);
  }

  private dMax() {
    return this.kotiD * 1.7;
  }

  /** Muuttaa etäisyyttä ja kiertoa niin, että lattian piste pysyy ruudun pisteen (px,py) alla. */
  private muunna(px0: number, py0: number, px1: number, py1: number, kerroin: number, kierto: number) {
    const j = this.j;
    const f0 = this.lattiapiste(px0, py0, this.tavoite());
    j.lnD.tavoite = Math.log(rajaa(Math.exp(j.lnD.tavoite) * kerroin, D_MIN, this.dMax()));
    j.kaanto.tavoite += kierto;
    const f1 = this.lattiapiste(px1, py1, this.tavoite());
    j.x.tavoite += f0.x - f1.x;
    j.z.tavoite += f0.z - f1.z;
    this.rajaaKohde();
  }

  private nipistys() {
    const [a, b] = [...this.osoittimet.values()];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      vali: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)),
      kulma: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }

  private alas = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button > 2) return;
    this.el.setPointerCapture(e.pointerId);
    const p = this.paikka(e);
    this.osoittimet.set(e.pointerId, p);
    if (this.osoittimet.size === 1) {
      this.ele = e.button === 2 || e.button === 1 || e.shiftKey ? 'siirto' : 'kierto';
      this.ed = { ...this.ed, x: p.x, y: p.y, t: e.timeStamp };
      this.vauhti = { k: 0, t: 0 };
      this.napautus.liike = 0;
      this.napautus.alku = e.timeStamp;
    } else if (this.osoittimet.size === 2) {
      this.ele = 'nipistys';
      const n = this.nipistys();
      this.ed = { ...n, t: e.timeStamp };
      this.kierto = { summa: 0, paalla: false };
      this.napautus.liike = 99;
    }
  };

  private liike = (e: PointerEvent) => {
    const o = this.osoittimet.get(e.pointerId);
    if (!o) return;
    const p = this.paikka(e);
    o.x = p.x;
    o.y = p.y;
    const j = this.j;
    if (this.ele === 'nipistys' && this.osoittimet.size >= 2) {
      const n = this.nipistys();
      let dk = n.kulma - this.ed.kulma;
      if (dk > Math.PI) dk -= 2 * Math.PI;
      if (dk < -Math.PI) dk += 2 * Math.PI;
      this.kierto.summa += dk;
      if (!this.kierto.paalla && Math.abs(this.kierto.summa) > 0.16) this.kierto.paalla = true;
      this.muunna(this.ed.x, this.ed.y, n.x, n.y, this.ed.vali / n.vali, this.kierto.paalla ? dk : 0);
      this.ed = { ...n, t: e.timeStamp };
      this.kayttaja();
      return;
    }
    if (this.osoittimet.size !== 1) return;
    const dx = p.x - this.ed.x;
    const dy = p.y - this.ed.y;
    this.napautus.liike += Math.abs(dx) + Math.abs(dy);
    if (this.napautus.liike < 4) return;
    if (this.ele === 'siirto') {
      this.muunna(this.ed.x, this.ed.y, p.x, p.y, 1, 0);
    } else if (this.ele === 'kierto') {
      const k = 3.6 / Math.min(this.W, 520);
      j.kaanto.tavoite -= dx * k;
      j.kallistus.tavoite = rajaa(j.kallistus.tavoite - dy * k * 0.75, 0, KALLISTUS_MAX);
      const dt = Math.max(1, e.timeStamp - this.ed.t) / 1000;
      this.vauhti.k = this.vauhti.k * 0.6 + ((-dx * k) / dt) * 0.4;
      this.vauhti.t = e.timeStamp;
    }
    this.ed = { ...this.ed, x: p.x, y: p.y, t: e.timeStamp };
    this.kayttaja();
  };

  private ylos = (e: PointerEvent) => {
    if (!this.osoittimet.has(e.pointerId)) return;
    const p = this.osoittimet.get(e.pointerId)!;
    this.osoittimet.delete(e.pointerId);
    if (this.osoittimet.size === 1) {
      // nipistyksestä takaisin yhden sormen kiertoon
      const [o] = [...this.osoittimet.values()];
      this.ele = 'kierto';
      this.ed = { ...this.ed, x: o.x, y: o.y, t: e.timeStamp };
      this.vauhti = { k: 0, t: 0 };
      return;
    }
    if (this.osoittimet.size > 0) return;
    if (this.ele === 'kierto' && e.timeStamp - this.vauhti.t < 60 && Math.abs(this.vauhti.k) > 0.4) {
      // liike jatkuu hetken
      this.j.kaanto.tavoite += rajaa(this.vauhti.k, -9, 9) * 0.16;
      this.kireys = 9;
      this.pyyda();
    }
    this.ele = null;
    // kaksoisnapautus: lähemmäs tai takaisin kotiin
    if (e.type === 'pointerup' && this.napautus.liike < 8 && e.timeStamp - this.napautus.alku < 320) {
      const n = this.napautus;
      this.kunNapautus?.();
      if (e.timeStamp - n.t < 340 && Math.hypot(p.x - n.x, p.y - n.y) < 36) {
        n.t = 0;
        this.kaksoisnapautus(p.x, p.y);
      } else {
        n.t = e.timeStamp;
        n.x = p.x;
        n.y = p.y;
      }
    }
  };

  private kaksoisnapautus(px: number, py: number) {
    const lahella = Math.exp(this.j.lnD.tavoite) < this.kotiD * 0.6;
    if (lahella) {
      this.asetaVapaa(false);
      this.koti();
      return;
    }
    const f = this.lattiapiste(px, py, this.tavoite());
    this.j.x.tavoite = f.x;
    this.j.z.tavoite = f.z;
    this.rajaaKohde();
    this.j.lnD.tavoite = Math.log(Math.max(D_MIN, Math.min(this.kotiD * 0.3, 70)));
    this.asetaVapaa(true);
    this.kireys = 7.5;
    this.pyyda();
  }

  private rulla = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.paikka(e);
    const yks = e.deltaMode === 1 ? 32 : 1;
    const kerroin = Math.exp(rajaa(e.deltaY * yks, -240, 240) * (e.ctrlKey ? 0.011 : 0.0016));
    this.muunna(p.x, p.y, p.x, p.y, kerroin, 0);
    this.kayttaja();
  };

  private nappain = (e: KeyboardEvent) => {
    const j = this.j;
    switch (e.key) {
      case 'ArrowLeft': j.kaanto.tavoite -= 0.18; break;
      case 'ArrowRight': j.kaanto.tavoite += 0.18; break;
      case 'ArrowUp': j.kallistus.tavoite = rajaa(j.kallistus.tavoite - 0.12, 0, KALLISTUS_MAX); break;
      case 'ArrowDown': j.kallistus.tavoite = rajaa(j.kallistus.tavoite + 0.12, 0, KALLISTUS_MAX); break;
      case '+':
      case '=': j.lnD.tavoite = Math.log(rajaa(Math.exp(j.lnD.tavoite) * 0.8, D_MIN, this.dMax())); break;
      case '-': j.lnD.tavoite = Math.log(rajaa(Math.exp(j.lnD.tavoite) * 1.25, D_MIN, this.dMax())); break;
      case '0':
      case 'Home':
        e.preventDefault();
        this.asetaVapaa(false);
        this.koti();
        return;
      default: return;
    }
    e.preventDefault();
    this.kireys = 12;
    this.asetaVapaa(true);
    this.pyyda();
  };
}
