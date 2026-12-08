// Varjostimet: matto, lattia ja hapsut.
//
// Matto piirretään kokonaan varjostimessa kahdesta pienestä taulukosta
// (ks. malli/kudonta.ts): kuteen väri ja rivikartta. Palttinasidos, kuteen
// pyöreys, loimilangat ja rypyt lasketaan kuvapisteittäin, joten mattoa voi
// katsoa niin läheltä kuin haluaa ilman suuria tekstuureja.

/** Yhteinen valaistus: lämmin päivänvalo ikkunasta ja pehmeä taivaan valo. */
const VALO = /* glsl */ `
uniform vec3 uValo;    // suunta valoon
uniform vec3 uTausta;  // taustan väri (lineaarinen)

vec3 srgb(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 lin(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
float hila(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// Ylöspäin osoittava valkoinen pinta saa arvon ~1, joten kuteiden värit
// näkyvät sellaisinaan.
vec3 paivanvalo(vec3 n) {
  float k = pow(clamp(dot(n, uValo) * 0.5 + 0.5, 0.0, 1.0), 1.7);
  vec3 c = vec3(1.0, 0.972, 0.93) * (0.80 * k);
  c += mix(vec3(0.27, 0.24, 0.21), vec3(0.31, 0.32, 0.335), n.y * 0.5 + 0.5);
  return c;
}
// Huoneen valo himmenee hieman ikkunasta poispäin.
float huone(vec2 xz) { return 1.0 + 0.06 * clamp(dot(xz, normalize(uValo.xz)) / 240.0, -1.0, 1.0); }
`;

export const MATTO_VERT = /* glsl */ `
uniform vec2 uKoko;   // mm (leveys, pituus)
uniform float uVara;  // mm, tilaa epätasaiselle reunalle
uniform float uY;     // cm, pinnan korkeus lattiasta
attribute vec2 aSis;  // mm, siirtymä maton sisään päin (reunakehyksen sisäreuna)
varying vec2 vP;      // mm maton kulmasta
varying vec3 vMaailma;

void main() {
  vP = position.xy * (uKoko + 2.0 * uVara) + uKoko * 0.5 + aSis;
  vMaailma = vec3((vP.x - uKoko.x * 0.5) * 0.1, uY, (vP.y - uKoko.y * 0.5) * 0.1);
  gl_Position = projectionMatrix * viewMatrix * vec4(vMaailma, 1.0);
}
`;

export const MATTO_FRAG = /* glsl */ `
precision highp float;
precision highp sampler2D;

uniform sampler2D tVari;    // sarakkeet × rivit, kuteen väri
uniform sampler2D tRivit;   // rivikartta: (rivi, alku mm, korkeus mm, epätasaisuus)
uniform sampler2D tKohina;
uniform vec2 uKoko;         // mm
uniform vec2 uRuudukko;     // (sarakkeet, rivit)
uniform vec3 uLoimi;        // lineaarinen
uniform float uEp;          // kuteiden keskimääräinen epätasaisuus
uniform float uKerros;      // 0 = pinta, 1.. = reunan paksuuden kerrokset
uniform float uSisennys;    // mm, kerroksen reunan sisennys (pyöristää maton reunan)
uniform float uSavy;        // kerroksen kirkkaus

varying vec2 vP;
varying vec3 vMaailma;

${VALO}

const float WS = 5.0;       // loimilankojen väli (mm)
const float PI = 3.141592653589793;
const float LUKKO = 0.6;    // kuinka paljon kude pullistuu naapuririvin puolelle (mm)

float gFp;                  // mm / kuvapiste

vec4 riviAt(float y) {
  float i = clamp(floor(y), 0.0, uKoko.y - 1.0);
  float ry = floor(i / 1024.0);
  return texelFetch(tRivit, ivec2(int(i - ry * 1024.0), int(ry)), 0);
}

// Kude pisteessä p. k = (rivi, alaraja, yläraja, epätasaisuus);
// s = +1 kohdassa, jossa kude kulkee loimilangan yli, −1 jossa ali.
// Vierekkäiset rivit lomittuvat: kude on leveimmillään siinä, missä
// naapuririvi on loimen alla.
void kudeAt(vec2 p, out vec4 k, out float s, out float fy) {
  float c = sin(PI * p.x / WS);
  vec4 r = riviAt(p.y);
  s = c * (1.0 - 2.0 * mod(r.x, 2.0));
  float lo = r.y - LUKKO * s;
  float hi = r.y + r.z + LUKKO * s;
  if (p.y < lo && r.x > 0.5) {
    r = riviAt(r.y - 0.5);
    s = -s;
    lo = r.y - LUKKO * s;
    hi = r.y + r.z + LUKKO * s;
  } else if (p.y >= hi && r.x < uRuudukko.y - 1.5) {
    r = riviAt(r.y + r.z + 0.5);
    s = -s;
    lo = r.y - LUKKO * s;
    hi = r.y + r.z + LUKKO * s;
  }
  fy = clamp((p.y - lo) / max(hi - lo, 0.001), 0.0, 1.0);
  k = vec4(r.x, lo, hi, r.w);
}

float profiili(float fy) { return 1.0 - pow(abs(2.0 * fy - 1.0), 2.6); }

// Pinnan korkeus (mm). lm = loimilangan peitto tässä kohdassa.
float korkeus(vec2 p, out vec4 k, out float s, out float fy, out float lm) {
  kudeAt(p, k, s, fy);
  float h = k.z - k.y;
  float prof = profiili(fy);
  float z = prof * mix(0.62, 1.0, smoothstep(-1.0, 1.0, s));

  // rypyt: kohina venytettynä kuteen suuntaan, joka rivillä eri kohdasta
  float lod = max(0.0, log2(gFp / 0.17));
  vec2 kp = vec2(p.x / 380.0, p.y / 44.0) + k.x * vec2(0.37, 0.11);
  float n = textureLod(tKohina, kp, lod).g;
  z *= 1.0 + (n - 0.5) * 1.25 * k.w;

  // loimilanka kuteen päällä
  float du = (fract(p.x / WS) - 0.5) * WS;
  float lanka = 1.0 - smoothstep(0.50, 0.85, abs(du));
  lm = lanka * step(s, 0.0) * smoothstep(0.0, 0.10, fy) * smoothstep(1.0, 0.90, fy);
  lm *= step(0.0, p.x) * step(p.x, uKoko.x);  // reunan yli ei kulje loimilankaa
  float zl = 0.62 * prof + 0.30 * sqrt(max(0.0, 1.0 - du * du / 0.72));
  z = mix(z, max(z, zl), lm);
  return z * 0.40 * h;
}

void main() {
  // Derivaatat lasketaan ennen discard-lausetta: sen jälkeen ne eivät ole luotettavia.
  vec2 dPx = dFdx(vP);
  vec2 dPy = dFdy(vP);
  gFp = max(length(dPx), length(dPy));
  float tarkkuus = 1.0 - smoothstep(0.9, 2.8, gFp);  // 1 läheltä, 0 kaukaa

  // rivit eivät ole viivasuoria
  vec2 p = vP;
  float aalto = textureLod(tKohina, vec2(vP.x / 1500.0, vP.y / 460.0), 0.0).r - 0.5;
  p.y += aalto * (0.7 + 2.4 * uEp);

  vec4 k; float s, fy, lm;
  float z0 = korkeus(p, k, s, fy, lm);

  // Ääriviiva: hulpioreunassa näkyvät kuteen käännökset, ja reuna elää hieman.
  float kaari = (1.0 - sqrt(max(0.0, 1.0 - pow(2.0 * fy - 1.0, 2.0)))) * 1.3;
  float rv = (textureLod(tKohina, vec2(0.13, vP.y / 2700.0), 0.0).r - 0.5) * (2.0 + 9.0 * uEp);
  float ro = (textureLod(tKohina, vec2(0.71, vP.y / 2700.0), 0.0).r - 0.5) * (2.0 + 9.0 * uEp);
  float sdx = max(rv + kaari - p.x, p.x - (uKoko.x + ro - kaari));
  float sdy = k.x < 0.5 ? k.y - p.y : (k.x > uRuudukko.y - 1.5 ? p.y - k.z : -1000.0);
  float sd = max(sdx, sdy) + uSisennys;
  float alfa = clamp(0.5 - sd / max(gFp, 0.0001), 0.0, 1.0);
  if (alfa < 0.004) discard;

  // Kaukaa katsottuna: kuteiden suodatettu väri, loimen osuus mukana.
  float ph = max(k.z - k.y, 1.0);
  vec2 uv = vec2(p.x / (WS * uRuudukko.x), (k.x + fy) / uRuudukko.y);
  vec2 mitta = vec2(WS * uRuudukko.x, ph * uRuudukko.y);
  vec3 kaukaa = textureGrad(tVari, uv, dPx / mitta, dPy / mitta).rgb;
  kaukaa = mix(kaukaa, uLoimi, 0.089) * 0.808;  // sovitettu lähikuvan keskikirkkauteen
  float laikku = textureLod(tKohina, vP / vec2(310.0, 190.0), 0.0).r;
  kaukaa *= 0.965 + 0.07 * laikku;

  // reuna pyöristyy
  float reuna = mix(0.74, 1.0, smoothstep(0.0, 2.4, -sd));
  vec3 v = normalize(cameraPosition - vMaailma);
  vec3 vari = kaukaa * paivanvalo(vec3(0.0, 1.0, 0.0)) * (1.0 + 0.10 * pow(1.0 - clamp(v.y, 0.0, 1.0), 3.0));

  if (uKerros < 0.5 && tarkkuus > 0.002) {
    // Läheltä: pinnan muoto ja loimilangat.
    float e = max(0.2, gFp * 0.75);
    vec4 k2; float s2, fy2, lm2;
    float zx = korkeus(p + vec2(e, 0.0), k2, s2, fy2, lm2);
    float zy = korkeus(p + vec2(0.0, e), k2, s2, fy2, lm2);
    vec3 n = normalize(vec3(-(zx - z0) / e, 1.0, -(zy - z0) / e));

    int sarake = int(clamp(floor(p.x / WS), 0.0, uRuudukko.x - 1.0));
    vec3 kude = texelFetch(tVari, ivec2(sarake, int(k.x)), 0).rgb;
    float lod = max(0.0, log2(gFp / 0.1));
    float kuitu = textureLod(tKohina, vec2(p.x / 150.0, p.y / 24.0) + k.x * vec2(0.23, 0.41), lod).b;
    kude *= 1.0 + (kuitu - 0.5) * (0.16 + 0.22 * k.w);

    float du = (fract(p.x / WS) - 0.5) * WS;
    float kierre = 0.5 + 0.5 * sin((p.y * 1.6 + du * 3.6) * 3.4);
    vec3 lanka = uLoimi * (0.80 + 0.30 * kierre) + 0.012;

    float prof = profiili(fy);
    float ao = mix(0.52, 1.0, smoothstep(0.0, 0.62, prof));
    ao *= mix(1.0, 0.90, (1.0 - smoothstep(-1.0, 1.0, s)) * (1.0 - lm));
    vec3 lahelta = mix(kude * ao, lanka * mix(0.75, 1.0, prof), lm);

    // Kaukokuvan vakiot on sovitettu niin, että keskikirkkaus pysyy samana
    // lähennettäessä; siksi sekoitetaan valmiiksi valaistut värit.
    float nukka = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
    vari = mix(vari, lahelta * paivanvalo(n) * (1.0 + 0.10 * nukka), tarkkuus);
  }

  vari *= reuna * huone(vMaailma.xz);
  if (uKerros > 0.5) vari = kaukaa * uSavy * huone(vMaailma.xz);

  vari = srgb(vari) + (hila(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(vari, alfa);
}
`;

export const LATTIA_VERT = /* glsl */ `
varying vec3 vMaailma;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vMaailma = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const LATTIA_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tKohina;
uniform vec2 uMatto;     // maton puolikas koko (cm)
uniform float uHapsu;    // hapsujen pituus (cm)
uniform float uSade;     // lattia häipyy taustaan tästä etäisyydestä alkaen (cm)
varying vec3 vMaailma;

${VALO}

float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float laatikko(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

void main() {
  vec2 p = vMaailma.xz;
  float fp = max(length(dFdx(p)), length(dFdy(p)));  // cm / kuvapiste

  // Lautalattia: laudat maton pituussuuntaan.
  const float LEVEYS = 13.5;
  float ix = floor(p.x / LEVEYS);
  float fx = p.x / LEVEYS - ix;
  float pit = 180.0 + 90.0 * h1(ix + 31.7);
  float zz = (p.y + h1(ix) * 500.0) / pit;
  float iz = floor(zz);
  float fz = zz - iz;
  float id = h2(vec2(ix, iz));

  vec3 c = mix(lin(vec3(0.770, 0.680, 0.565)), lin(vec3(0.812, 0.730, 0.622)), id);
  float juova = texture(tKohina, vec2(p.x / 46.0 + id * 7.0, p.y / 640.0 + id * 3.0)).g;
  float syy = texture(tKohina, vec2(p.x / 11.0 + id * 13.0, p.y / 300.0 + id * 5.0)).b;
  c *= 1.0 + (juova - 0.5) * 0.15 + (syy - 0.5) * 0.08;

  float sx = min(fx, 1.0 - fx) * LEVEYS;
  float sz = min(fz, 1.0 - fz) * pit;
  float sl = max(0.07, fp);
  float sauma = min(smoothstep(0.0, sl, sx), smoothstep(0.0, sl, sz));
  c *= 1.0 - (1.0 - sauma) * 0.5 * min(1.0, 0.085 / sl);

  // Maton ja hapsujen kosketusvarjot.
  float d = max(laatikko(p + normalize(uValo.xz) * 0.5, uMatto), 0.0);
  float varjo = 0.40 * exp(-d / 1.3) + 0.11 * exp(-d / 6.5);
  float dh = laatikko(p, uMatto + vec2(-0.6, uHapsu - 0.8));
  varjo = max(varjo, 0.14 * (1.0 - smoothstep(-1.2, 1.6, dh)));
  c *= 1.0 - varjo;

  vec3 v = normalize(cameraPosition - vMaailma);
  vec3 vari = c * paivanvalo(vec3(0.0, 1.0, 0.0)) * huone(p);
  // lakkapinnan himmeä kiilto
  vec3 hv = normalize(v + uValo);
  vari += pow(max(hv.y, 0.0), 36.0) * 0.07 * (0.5 + syy);
  vari += pow(1.0 - max(v.y, 0.0), 5.0) * 0.10;

  float r = length(p);
  vari = mix(vari, uTausta, smoothstep(uSade, uSade + 230.0, r));
  gl_FragColor = vec4(srgb(vari) + (hila(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}
`;

// Hapsut piirretään samaan tapaan kuin matto: yksi kaistale maton kummassakin
// päässä, ja langat, solmut ja niiden varjot lasketaan kuvapisteittäin.
export const HAPSU_VERT = /* glsl */ `
uniform vec2 uKoko;   // mm
uniform float uY;     // cm
varying vec3 vH;      // (poikittain mm, etäisyys maton päästä mm, kumpi pää)
varying vec3 vMaailma;

void main() {
  float u = mix(-12.0, uKoko.x + 12.0, position.x);
  float t = position.y;
  float suunta = position.z < 0.5 ? -1.0 : 1.0;
  float y = mix(uY * 0.5, 0.05, smoothstep(0.0, 14.0, t));
  vH = vec3(u, t, position.z);
  vMaailma = vec3((u - uKoko.x * 0.5) * 0.1, y, suunta * (uKoko.y * 0.5 + t) * 0.1);
  gl_Position = projectionMatrix * viewMatrix * vec4(vMaailma, 1.0);
}
`;

export const HAPSU_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uLoimi;
uniform vec2 uKoko;      // mm
uniform float uPituus;   // hapsun pituus (mm)
varying vec3 vH;
varying vec3 vMaailma;

${VALO}

// Satunnaisluku solmuryhmän, langan ja käyttötarkoituksen numeroista.
float gPaa;
float sat(float ryhma, float lanka, float mika) {
  uint x = uint(ryhma + 2.0) * 73856093u ^ uint(lanka + 1.0) * 19349663u ^ uint(mika) * 83492791u ^ uint(gPaa) * 2654435761u;
  x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16;
  return float(x >> 8) * (1.0 / 16777216.0);
}

// Kuinka suuren osan kuvapisteestä (leveys fp) peittää kaista, jonka
// keskikohta on etäisyydellä d ja puolileveys w.
float kaista(float d, float w, float fp) {
  return clamp((min(d + 0.5 * fp, w) - max(d - 0.5 * fp, -w)) / fp, 0.0, 1.0);
}

void main() {
  float u = vH.x;
  float t = vH.y;
  gPaa = floor(vH.z + 0.5);
  float fp = max(max(length(dFdx(vH.xy)), length(dFdy(vH.xy))), 0.0005);
  float tarkkuus = 1.0 - smoothstep(0.5, 1.6, fp);

  // Loimilangat on solmittu neljän langan ryhmiin.
  float ryhmia = max(1.0, floor(uKoko.x / 20.0 + 0.5));
  float C = uKoko.x / ryhmia;
  float ci = floor(u / C);

  float lapi = 1.0;        // kuinka paljon lattiaa näkyy lankojen välistä
  float varjo = 0.0;
  vec3 summa = vec3(0.0);
  float paino = 0.0;
  float solmu = 0.0;
  vec3 solmuvari = vec3(0.0);

  for (int dc = -1; dc <= 1; dc++) {
    float c = ci + float(dc);
    if (c < 0.0 || c > ryhmia - 1.0) continue;
    float kx = (c + 0.5) * C + (sat(c, 9.0, 0.0) - 0.5) * 2.6;
    float kt = 4.6 + (sat(c, 9.0, 1.0) - 0.5) * 1.8;

    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float pit = uPituus * (0.80 + 0.20 * sat(c, fi, 2.0));
      float x;
      if (t < kt) {
        float x0 = (c + (fi + 0.5) / 4.0) * C;
        x = mix(x0, kx + (fi - 1.5) * 0.5, smoothstep(0.0, 1.0, t / kt));
      } else {
        float tau = (t - kt) / (uPituus - kt);
        float levitys = (fi - 1.5) * 3.3 * (0.45 + sat(c, fi, 3.0));
        float vaihe = 6.283 * sat(c, fi, 5.0);
        float mutka = (sin(tau * (2.5 + 4.5 * sat(c, fi, 4.0)) + vaihe) - sin(vaihe)) * (0.5 + 1.5 * tau);
        x = kx + (fi - 1.5) * 0.5 + levitys * pow(tau, 0.8) + mutka;
      }
      float d = u - x;
      float paa = clamp((pit - t) / fp + 0.5, 0.0, 1.0);
      float p = kaista(d, 0.56, fp) * paa;

      float nx = clamp(d / 0.56, -1.0, 1.0);
      vec3 n = normalize(vec3(nx * 0.9, sqrt(max(0.0, 1.0 - nx * nx)) + 0.25, 0.0));
      float kierre = 0.5 + 0.5 * sin(t * 4.2 + nx * 2.2 + fi * 2.1 + c);
      vec3 c3 = uLoimi * (0.86 + 0.20 * sat(c, fi, 6.0)) * mix(1.0, 0.80 + 0.30 * kierre, tarkkuus) + 0.012;
      c3 *= mix(vec3(0.97), paivanvalo(n), tarkkuus);
      summa += c3 * p;
      paino += p;
      lapi *= 1.0 - p;

      float fv = max(fp, 1.3);
      varjo = max(varjo, kaista(d - 0.5, 1.0, fv) * clamp((pit - t) / fv + 0.5, 0.0, 1.0));
    }

    // solmu
    vec2 q = vec2(u - kx, t - kt);
    float R = 2.15;
    float dk = length(q);
    float ps = clamp((R - dk) / fp + 0.5, 0.0, 1.0);
    if (ps > solmu) {
      solmu = ps;
      vec3 n = normalize(vec3(q.x, sqrt(max(0.0, R * R - dk * dk)) + 0.5, 0.0));
      float kierros = 0.5 + 0.5 * sin(q.x * 3.4 + q.y * 2.6 + c * 1.7);
      solmuvari = (uLoimi * (0.80 + 0.22 * kierros) + 0.012) * mix(vec3(0.97), paivanvalo(n), tarkkuus);
    }
    varjo = max(varjo, 1.0 - smoothstep(R * 0.5, R + 1.6 + fp, length(q - vec2(0.7, 0.0))));
  }

  float peitto = 1.0 - lapi;
  vec3 vari = paino > 0.0 ? summa / paino : vec3(0.0);
  vari = mix(vari, solmuvari, solmu);
  float a = max(peitto, solmu);
  // kaistaleen reunoilla ja maton alla ei piirretä mitään
  a *= step(-3.0, t);
  float va = 0.30 * varjo * (1.0 - a);

  vec3 ulos = srgb(vari * huone(vMaailma.xz)) * a + vec3(0.11, 0.08, 0.06) * va;
  gl_FragColor = vec4(ulos, a + va);
}
`;
