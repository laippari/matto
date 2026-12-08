// Saumattomasti toistuva kohinatekstuuri varjostimille.
// r = laajat piirteet, g = keskikokoiset, b = hienot, a = hienoimmat.

import * as THREE from 'three';
import { arpa } from '../malli/satunnainen';

/** Jaksollinen gradienttikohina, useita oktaaveja. Palauttaa arvot keskiarvolla 0. */
function kanava(koko: number, jakso: number, oktaavit: number, siemen: number): Float32Array {
  const ulos = new Float32Array(koko * koko);
  const r = arpa(siemen);
  let amp = 1;
  for (let o = 0; o < oktaavit; o++, amp *= 0.5) {
    const P = jakso << o;
    if (P > koko / 2) break;
    const gx = new Float32Array(P * P);
    const gy = new Float32Array(P * P);
    for (let i = 0; i < P * P; i++) {
      const a = r() * Math.PI * 2;
      gx[i] = Math.cos(a);
      gy[i] = Math.sin(a);
    }
    const s = P / koko;
    for (let y = 0; y < koko; y++) {
      const fy = y * s;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const wy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
      const r0 = (y0 % P) * P;
      const r1 = ((y0 + 1) % P) * P;
      for (let x = 0; x < koko; x++) {
        const fx = x * s;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const wx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
        const c0 = x0 % P;
        const c1 = (x0 + 1) % P;
        const a = gx[r0 + c0] * tx + gy[r0 + c0] * ty;
        const b = gx[r0 + c1] * (tx - 1) + gy[r0 + c1] * ty;
        const c = gx[r1 + c0] * tx + gy[r1 + c0] * (ty - 1);
        const d = gx[r1 + c1] * (tx - 1) + gy[r1 + c1] * (ty - 1);
        const ab = a + (b - a) * wx;
        const cd = c + (d - c) * wx;
        ulos[y * koko + x] += (ab + (cd - ab) * wy) * amp;
      }
    }
  }
  return ulos;
}

export function kohinatekstuuri(koko = 256): THREE.DataTexture {
  const data = new Uint8Array(koko * koko * 4);
  const jaksot = [4, 8, 16, 32];
  for (let k = 0; k < 4; k++) {
    const arvot = kanava(koko, jaksot[k], 4, 9001 + k * 131);
    let summa = 0;
    let nelio = 0;
    for (let i = 0; i < arvot.length; i++) {
      summa += arvot[i];
      nelio += arvot[i] * arvot[i];
    }
    const ka = summa / arvot.length;
    const haj = Math.sqrt(nelio / arvot.length - ka * ka) || 1;
    // keskiarvo 0.5, hajonta ~0.18
    for (let i = 0; i < arvot.length; i++) {
      data[i * 4 + k] = Math.max(0, Math.min(255, Math.round((0.5 + (arvot[i] - ka) / (haj * 5.5)) * 255)));
    }
  }
  const t = new THREE.DataTexture(data, koko, koko, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
