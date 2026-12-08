// Muunnelmat: samat kuteet eri tavoin raidoitettuina. Noppa arpoo uudet.
import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { KUDE, LOIMI, type Kude } from '../kuteet';
import { kudo, piirraPienoiskuva } from '../malli/kudonta';
import { TYYLIT, type Tyyli } from '../malli/raidoitus';
import { siemen, toimet, useTila } from '../tila';
import { useHiiriveto } from './hiiriveto';
import { Noppa } from './kuvakkeet';

const NIMET: Record<Tyyli, string> = {
  vaihtuva: 'Toistuva raita',
  paadyt: 'Päätyraidat',
  tasa: 'Tasaraita',
  peili: 'Peilattu raita',
  liuku: 'Liukuva vaihto',
  kapeneva: 'Kapenevat raidat',
  lohkot: 'Värikentät',
  viiva: 'Viivat',
  vuoro: 'Vuorokude',
  seka: 'Sekaraita',
};

const W = 44;

type PieniProps = {
  tyyli: Tyyli;
  valittu: boolean;
  kuteet: Kude[];
  loimi: string;
  leveys: number;
  pituus: number;
  kierros: number;
  korkeus: number;
};

const Pienoismatto = memo(function Pienoismatto(p: PieniProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const nappi = useRef<HTMLButtonElement>(null);
  const tiheys = Math.min(2, Math.ceil(window.devicePixelRatio || 1));

  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const kudos = kudo({
      kuteet: p.kuteet,
      loimi: p.loimi,
      leveys: p.leveys,
      pituus: p.pituus,
      tyyli: p.tyyli,
      siemen: siemen(p.tyyli, p.kierros),
      sarakkeet: 11,
    });
    piirraPienoiskuva(ctx, kudos, c.width, c.height);
  }, [p.kuteet, p.loimi, p.leveys, p.pituus, p.tyyli, p.kierros, p.korkeus, tiheys]);

  useEffect(() => {
    if (p.valittu) nappi.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [p.valittu]);

  return (
    <button
      ref={nappi}
      className="pieni"
      role="radio"
      aria-checked={p.valittu}
      aria-label={NIMET[p.tyyli]}
      title={NIMET[p.tyyli]}
      tabIndex={p.valittu ? 0 : -1}
      style={{ ['--loimi' as string]: p.loimi }}
      onClick={() => toimet.tyyli(p.tyyli)}
    >
      <canvas ref={ref} width={W * tiheys} height={p.korkeus * tiheys} style={{ width: W, height: p.korkeus }} />
    </button>
  );
});

/** Raidoituksia on valittavana vasta, kun matossa on vähintään kaksi kudetta. */
export function Muunnelmat() {
  const monta = useTila((t) => t.s.kuteet.length >= 2);
  return monta ? <Rivi /> : null;
}

function Rivi() {
  const s = useTila((t) => t.s);
  const [heitto, setHeitto] = useState(0);
  const vieritin = useRef<HTMLDivElement>(null);
  useHiiriveto(vieritin);
  const kuteet = useMemo(() => s.kuteet.map((id) => KUDE.get(id)).filter((k): k is Kude => !!k), [s.kuteet]);
  const loimi = LOIMI.get(s.loimi)?.c ?? '#e4dac2';
  // pienoiskuvan muoto seuraa mattoa, mutta pysyy rivissä
  const korkeus = Math.round(W * Math.min(1.9, Math.max(1.15, s.pituus / s.leveys)));

  const nuoli = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const i = (TYYLIT.indexOf(s.tyyli) + d + TYYLIT.length) % TYYLIT.length;
    toimet.tyyli(TYYLIT[i]);
    const napit = e.currentTarget.querySelectorAll<HTMLButtonElement>('button');
    napit[i]?.focus();
  };

  return (
    <div className="muunnelmat nousu">
      <button
        className="noppa lasi"
        aria-label="Arvo uudet raidoitukset"
        title="Arvo uudet raidoitukset"
        onClick={() => {
          setHeitto((h) => h + 1);
          toimet.noppa();
        }}
      >
        <span key={heitto} className={heitto ? 'pyorahdys' : undefined}>
          <Noppa />
        </span>
      </button>
      <div className="muunnelmat-vieritin" ref={vieritin} role="radiogroup" aria-label="Raidoitus" onKeyDown={nuoli}>
        {TYYLIT.map((tyyli) => (
          <Pienoismatto
            key={tyyli}
            tyyli={tyyli}
            valittu={s.tyyli === tyyli}
            kuteet={kuteet}
            loimi={loimi}
            leveys={s.leveys}
            pituus={s.pituus}
            kierros={s.kierros}
            korkeus={korkeus}
          />
        ))}
      </div>
    </div>
  );
}
