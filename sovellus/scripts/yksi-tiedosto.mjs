// Kokoaa käännöksen (dist/) yhdeksi HTML-tiedostoksi dist/yksi/index.html:
// skripti, tyylit ja fontti upotetaan sivuun. Tiedoston voi avata suoraan
// selaimessa tai jakaa esikatseluna ilman palvelinta.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
let html = readFileSync(join(dist, 'index.html'), 'utf8');
let osia = 0;

html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, polku) => {
  const css = readFileSync(join(dist, polku), 'utf8').replace(/url\(([^)]+?\.woff2)\)/g, (_m, osoite) => {
    const tiedosto = join(dist, dirname(polku), osoite.replace(/^["']|["']$/g, ''));
    return `url(data:font/woff2;base64,${readFileSync(tiedosto).toString('base64')})`;
  });
  if (/<\/style/i.test(css)) throw new Error('Tyyleissä on merkkijono </style: sitä ei voi upottaa.');
  osia++;
  return `<style>${css}</style>`;
});

html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, polku) => {
  const js = readFileSync(join(dist, polku), 'utf8');
  // Sivun sisällä skripti ei saa sisältää merkkijonoja, jotka selain tulkitsee HTML:ksi.
  if (js.includes('<!--')) throw new Error('Skriptissä on merkkijono <!--: sitä ei voi upottaa turvallisesti.');
  osia++;
  return `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>`;
});

if (osia !== 2) throw new Error('dist/index.html ei ole odotetun muotoinen: aja ensin `npm run build`.');
if (/\b(?:src|href)="\.\//.test(html)) throw new Error('Sivulle jäi viittaus erilliseen tiedostoon.');

mkdirSync(join(dist, 'yksi'), { recursive: true });
writeFileSync(join(dist, 'yksi', 'index.html'), html);
console.log(`dist/yksi/index.html: ${Math.round(Buffer.byteLength(html) / 1024)} kt`);
