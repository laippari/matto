// Näyttämö: matto lattialla päivänvalossa.

import * as THREE from 'three';
import type { Kudos } from '../malli/kudonta';
import { KARTTA_LEVEYS } from '../malli/kudonta';
import { Kamera, type Nakyma, type Reunat } from './kamera';
import { kohinatekstuuri } from './kohina';
import { HAPSU_FRAG, HAPSU_VERT, LATTIA_FRAG, LATTIA_VERT, MATTO_FRAG, MATTO_VERT } from './varjostimet';

/** Taustan väri: sama kuin sivun tausta, johon lattia häipyy. */
export const TAUSTA = '#e9e7e2';
const HAPSU_MM = 62;
const VARA_MM = 9;
const PEITTAVA = new Float32Array([0, 0, 0, 1]);

/** Maton paksuus kerroksina ylhäältä alas: korkeus (cm), reunan sisennys (mm) ja kirkkaus. */
const KERROKSET = [
  { y: 0.56, sisennys: 0.0, savy: 1 },
  { y: 0.47, sisennys: -0.55, savy: 0.84 },
  { y: 0.38, sisennys: -0.85, savy: 0.7 },
  { y: 0.28, sisennys: -0.85, savy: 0.56 },
  { y: 0.18, sisennys: -0.5, savy: 0.44 },
  { y: 0.08, sisennys: 0.25, savy: 0.34 },
];

export class Nayttamo {
  readonly kamera: Kamera;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private yhteiset: Record<string, THREE.IUniform>;
  private lattiaU: Record<string, THREE.IUniform>;
  private hapsuU: Record<string, THREE.IUniform>;
  private kohina: THREE.DataTexture;
  private raf = 0;
  private edellinen = 0;
  private liikkeessa = false;
  private koko: ResizeObserver;
  private tuhottu = false;
  private eka = true;

  constructor(
    private canvas: HTMLCanvasElement,
    valinnat: { vapaa?: (vapaa: boolean) => void; napautus?: () => void; rauhallinen?: boolean } = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(new THREE.Color(TAUSTA));
    this.kamera = new Kamera(canvas, { pyyda: this.pyyda, ...valinnat });
    this.kohina = kohinatekstuuri();
    this.kohina.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());

    const valo = new THREE.Vector3(-0.52, 0.76, -0.4).normalize();
    const tausta = new THREE.Color(TAUSTA);
    const yleiset = {
      uValo: { value: valo },
      uTausta: { value: new THREE.Vector3(tausta.r, tausta.g, tausta.b) },
      tKohina: { value: this.kohina },
    };
    const loimi = { value: new THREE.Vector3(0.8, 0.75, 0.6) };
    const kokoMm = { value: new THREE.Vector2(800, 2000) };

    // Matto: pinta ja sen alla kerrokset, joista syntyy maton paksuus.
    this.yhteiset = {
      ...yleiset,
      tVari: { value: null },
      tRivit: { value: null },
      uKoko: kokoMm,
      uRuudukko: { value: new THREE.Vector2(1, 1) },
      uLoimi: loimi,
      uEp: { value: 0.4 },
      uVara: { value: VARA_MM },
    };
    const taso = new THREE.PlaneGeometry(1, 1);
    taso.setAttribute('aSis', new THREE.Float32BufferAttribute(new Float32Array(8), 2));
    const kehys = kehysgeometria(VARA_MM + 16);
    KERROKSET.forEach((k, i) => {
      const m = new THREE.ShaderMaterial({
        uniforms: {
          ...this.yhteiset,
          uY: { value: k.y },
          uKerros: { value: i },
          uSisennys: { value: k.sisennys },
          uSavy: { value: k.savy },
        },
        vertexShader: MATTO_VERT,
        fragmentShader: MATTO_FRAG,
        side: THREE.DoubleSide,
      });
      m.alphaToCoverage = true;
      const mesh = new THREE.Mesh(i === 0 ? taso : kehys, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = i;
      this.scene.add(mesh);
    });

    // Hapsut: kaistale maton kummassakin päässä.
    this.hapsuU = { ...yleiset, uKoko: kokoMm, uLoimi: loimi, uY: { value: KERROKSET[0].y }, uPituus: { value: HAPSU_MM } };
    const hapsut = new THREE.Mesh(
      hapsugeometria(),
      new THREE.ShaderMaterial({
        uniforms: this.hapsuU,
        vertexShader: HAPSU_VERT,
        fragmentShader: HAPSU_FRAG,
        side: THREE.DoubleSide,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    hapsut.frustumCulled = false;
    hapsut.renderOrder = 20;
    this.scene.add(hapsut);

    // Lattia
    this.lattiaU = {
      ...yleiset,
      uMatto: { value: new THREE.Vector2(40, 100) },
      uHapsu: { value: HAPSU_MM / 10 },
      uSade: { value: 300 },
    };
    const lattia = new THREE.Mesh(
      new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ uniforms: this.lattiaU, vertexShader: LATTIA_VERT, fragmentShader: LATTIA_FRAG }),
    );
    lattia.frustumCulled = false;
    lattia.renderOrder = 10;
    this.scene.add(lattia);

    this.koko = new ResizeObserver(() => this.sovitaKoko());
    this.koko.observe(canvas);
    this.sovitaKoko();
    canvas.addEventListener('webglcontextrestored', this.pyyda);
  }

  /** Uusi kudos näkyviin. Koon muuttuessa kamera sovittaa maton ruutuun. */
  asetaKudos(k: Kudos, loimi: string) {
    const y = this.yhteiset;
    (y.tVari.value as THREE.Texture | null)?.dispose();
    (y.tRivit.value as THREE.Texture | null)?.dispose();

    const vari = new THREE.DataTexture(k.varit, k.sarakkeet, k.rivit, THREE.RGBAFormat, THREE.UnsignedByteType);
    vari.colorSpace = THREE.SRGBColorSpace;
    vari.minFilter = THREE.LinearMipmapLinearFilter;
    vari.magFilter = THREE.LinearFilter;
    vari.generateMipmaps = true;
    vari.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    vari.needsUpdate = true;

    const rivit = new THREE.DataTexture(k.rivikartta, KARTTA_LEVEYS, k.karttaKorkeus, THREE.RGBAFormat, THREE.FloatType);
    rivit.minFilter = rivit.magFilter = THREE.NearestFilter;
    rivit.generateMipmaps = false;
    rivit.needsUpdate = true;

    y.tVari.value = vari;
    y.tRivit.value = rivit;
    (y.uKoko.value as THREE.Vector2).set(k.leveys * 10, k.pituusMm);
    (y.uRuudukko.value as THREE.Vector2).set(k.sarakkeet, k.rivit);
    y.uEp.value = k.epatasaisuus;
    const c = new THREE.Color(loimi);
    (y.uLoimi.value as THREE.Vector3).set(c.r, c.g, c.b);

    (this.lattiaU.uMatto.value as THREE.Vector2).set(k.leveys / 2, k.pituus / 2);
    this.lattiaU.uSade.value = Math.max(k.leveys, k.pituus) * 0.5 + 170;

    this.kamera.asetaAlue({ leveys: k.leveys, pituus: k.pituus, korkeus: KERROKSET[0].y, hapsu: HAPSU_MM / 10 }, this.eka);
    if (this.eka) {
      this.eka = false;
      this.kamera.esittele();
    }
    this.pyyda();
  }

  asetaReunat(r: Reunat, heti = false) {
    this.kamera.asetaReunat(r, heti);
  }

  asetaNakyma(n: Nakyma) {
    this.kamera.asetaNakyma(n);
  }

  tuhoa() {
    this.tuhottu = true;
    cancelAnimationFrame(this.raf);
    this.koko.disconnect();
    this.kamera.tuhoa();
    this.canvas.removeEventListener('webglcontextrestored', this.pyyda);
    (this.yhteiset.tVari.value as THREE.Texture | null)?.dispose();
    (this.yhteiset.tRivit.value as THREE.Texture | null)?.dispose();
    this.kohina.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.renderer.dispose();
  }

  private sovitaKoko() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.kamera.asetaKoko(w, h);
    // piirretään heti, ettei kuva välähdä koon muuttuessa
    this.piirra(0);
  }

  private pyyda = () => {
    if (!this.raf && !this.tuhottu) this.raf = requestAnimationFrame(this.kehys);
  };

  private kehys = (t: number) => {
    this.raf = 0;
    // Tauon jälkeen liike alkaa alusta; kesken liikkeen hidaskin laite etenee oikeaa vauhtia.
    const dt = this.liikkeessa ? Math.min(0.1, Math.max(0.001, (t - this.edellinen) / 1000)) : 1 / 60;
    this.edellinen = t;
    this.liikkeessa = this.piirra(dt);
    if (this.liikkeessa) this.pyyda();
  };

  private piirra(dt: number): boolean {
    if (this.tuhottu || !this.yhteiset.tVari.value) return false;
    const liikkuu = this.kamera.askel(dt);
    this.renderer.render(this.scene, this.kamera.kamera);
    // Reunojen pehmennys kulkee alfakanavan kautta, joten reunapisteisiin jää
    // läpinäkyvyyttä ja sivun tausta kuultaisi niistä vaaleana viivana.
    // Kuva on aina peittävä: alfa täyteen koko pinnalta.
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    gl.colorMask(false, false, false, true);
    gl.clearBufferfv(gl.COLOR, 0, PEITTAVA);
    gl.colorMask(true, true, true, true);
    return liikkuu;
  }
}

/**
 * Kehys maton reunoille: ulkoreuna maton kulmissa, sisäreuna annetun
 * verran (mm) sisempänä. Pinnan alla olevista kerroksista näkyy vain reuna.
 */
function kehysgeometria(leveysMm: number): THREE.BufferGeometry {
  const kulmat = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];
  const paikat: number[] = [];
  const sis: number[] = [];
  for (const [x, y] of kulmat) {
    paikat.push(x, y, 0, x, y, 0);
    sis.push(0, 0, -Math.sign(x) * leveysMm, -Math.sign(y) * leveysMm);
  }
  const indeksit: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 2;
    const b = ((i + 1) % 4) * 2;
    indeksit.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(paikat, 3));
  g.setAttribute('aSis', new THREE.Float32BufferAttribute(sis, 2));
  g.setIndex(indeksit);
  return g;
}

/** Kaistaleet maton päissä: x = 0..1 poikittain, y = etäisyys päästä (mm), z = kumpi pää. */
function hapsugeometria(): THREE.BufferGeometry {
  const t = [-3, 0, 3, 6, 10, 14, HAPSU_MM + 2];
  const paikat: number[] = [];
  const indeksit: number[] = [];
  for (let paa = 0; paa < 2; paa++) {
    const alku = paikat.length / 3;
    for (const y of t) paikat.push(0, y, paa, 1, y, paa);
    for (let i = 0; i < t.length - 1; i++) {
      const a = alku + i * 2;
      indeksit.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(paikat, 3));
  g.setIndex(indeksit);
  return g;
}
