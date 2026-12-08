// Kerä: kude lankakeränä. Värit tulevat kuteen kudontasävyistä.
import type { CSSProperties } from 'react';
import type { Kude } from '../kuteet';
// Kerän langat: pallon leveyspiirejä kolmeen suuntaan (scripts/keramuoto.py).
import muoto from './keramuoto.json';

/** Kerän muoto piirretään kerran; jokainen kerä viittaa siihen omilla väreillään. */
export function Keramuoto() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <radialGradient id="kera-valo" cx="0.36" cy="0.28" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="0.72" stopColor="#1c2433" stopOpacity="0.05" />
          <stop offset="1" stopColor="#1c2433" stopOpacity="0.34" />
        </radialGradient>
        <clipPath id="kera-leike">
          <circle cx="24" cy="24" r="24" />
        </clipPath>
        <symbol id="kera" viewBox="0 0 48 48">
          <circle cx="24" cy="24" r="24" className="k0" />
          <g clipPath="url(#kera-leike)" fill="none" strokeLinecap="round">
            {/* pohjakierrokset */}
            <path className="k1" strokeWidth="1.15" d={muoto.a1} />
            <path className="k2" strokeWidth="1.5" d={muoto.a2} />
            {/* vyö toiseen suuntaan */}
            <path className="v3" d={muoto.bv} />
            <path className="k1" strokeWidth="1.15" d={muoto.b1} />
            <path className="k2" strokeWidth="1.5" d={muoto.b2} />
            {/* päällimmäinen vyö */}
            <path className="v0" d={muoto.cv} />
            <path className="k1" strokeWidth="1.15" d={muoto.c1} />
            <path className="k2" strokeWidth="1.5" d={muoto.c2} />
          </g>
          <circle cx="24" cy="24" r="24" fill="url(#kera-valo)" />
          <circle cx="24" cy="24" r="23.5" fill="none" stroke="#1c2433" strokeOpacity="0.22" />
        </symbol>
      </defs>
    </svg>
  );
}

export function Kera({ kude }: { kude: Kude }) {
  const s = kude.s;
  const kirjava = s.length > 1;
  // kirjavassa kuteessa langat ja vyöt saavat kuteen omat sävyt
  const varit: Record<string, string> = kirjava
    ? { '--k0': s[0][0], '--k1': s[1][0], '--k2': (s[2] ?? s[0])[0], '--k3': (s[3] ?? s[1])[0] }
    : { '--k0': kude.c };
  return (
    <svg className={kirjava ? 'kera kirjava' : 'kera'} viewBox="0 0 48 48" style={varit as CSSProperties} aria-hidden="true">
      <use href="#kera" />
    </svg>
  );
}

export const kuteenNimi = (k: Kude) => (k.v ? `${k.n}, ${k.v}` : k.n);
