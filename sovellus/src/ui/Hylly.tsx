// Kudehylly: kaupoista saatavat kuteet lajeittain ja värin mukaan järjestettyinä.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { KUTEET_LAJEITTAIN, LAJIT, type Kude } from '../kuteet';
import { toimet, useTila } from '../tila';
import { useHiiriveto } from './hiiriveto';
import { Kera, kuteenNimi } from './Kera';

const RIVEJA = 3;

/** Värikirjo hyllyn alla: näyttää, missä kohdassa hyllyä ollaan, ja siitä voi vetää. */
function Kirjo({ kuteet, vieritin }: { kuteet: Kude[]; vieritin: RefObject<HTMLDivElement | null> }) {
  const [ikkuna, setIkkuna] = useState<{ a: number; l: number } | null>(null);
  const veto = useRef(false);

  const tausta = useMemo(() => {
    const sarakkeet: string[] = [];
    for (let i = 0; i < kuteet.length; i += RIVEJA) sarakkeet.push(kuteet[Math.min(kuteet.length - 1, i + 1)].c);
    const n = sarakkeet.length;
    return `linear-gradient(90deg, ${sarakkeet.map((c, i) => `${c} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(',')})`;
  }, [kuteet]);

  useEffect(() => {
    const el = vieritin.current;
    if (!el) return;
    const paivita = () => {
      const koko = el.scrollWidth;
      setIkkuna(koko > el.clientWidth + 4 ? { a: el.scrollLeft / koko, l: el.clientWidth / koko } : null);
    };
    paivita();
    el.addEventListener('scroll', paivita, { passive: true });
    const ro = new ResizeObserver(paivita);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', paivita);
      ro.disconnect();
    };
  }, [vieritin, kuteet]);

  const siirry = (e: PointerEvent<HTMLDivElement>) => {
    const el = vieritin.current;
    if (!el) return;
    const r = e.currentTarget.getBoundingClientRect();
    const kohta = (e.clientX - r.left) / r.width;
    el.scrollLeft = kohta * el.scrollWidth - el.clientWidth / 2;
  };

  if (!ikkuna) return <div className="kirjo tyhja" />;
  return (
    <div
      className="kirjo"
      onPointerDown={(e) => {
        veto.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        siirry(e);
      }}
      onPointerMove={(e) => veto.current && siirry(e)}
      onPointerUp={() => (veto.current = false)}
      onPointerCancel={() => (veto.current = false)}
    >
      <div className="kirjo-nauha" style={{ background: tausta }} />
      <div className="kirjo-ikkuna" style={{ left: `${ikkuna.a * 100}%`, width: `${ikkuna.l * 100}%` }} />
    </div>
  );
}

export function Hylly({ kunTaynna }: { kunTaynna: () => void }) {
  const laji = useTila((t) => t.laji);
  const valitut = useTila((t) => t.s.kuteet);
  const kuteet = KUTEET_LAJEITTAIN[laji];
  const vieritin = useRef<HTMLDivElement>(null);
  const juuri = useRef<HTMLDivElement>(null);
  const [nimi, setNimi] = useState<{ teksti: string; x: number; y: number; n: number } | null>(null);
  const [kohdistus, setKohdistus] = useState(0);
  useHiiriveto(vieritin);

  // lajin vaihtuessa hylly alkaa alusta, ellei siinä ole valittua kudetta
  useEffect(() => {
    const el = vieritin.current;
    if (!el) return;
    const eka = el.querySelector<HTMLElement>('.kerapaikka[aria-pressed="true"]');
    el.scrollLeft = eka ? Math.max(0, eka.offsetLeft - el.clientWidth / 2 + 25) : 0;
    setKohdistus(0);
    setNimi(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laji]);

  useEffect(() => {
    if (!nimi) return;
    const t = setTimeout(() => setNimi(null), 1900);
    return () => clearTimeout(t);
  }, [nimi]);

  const valitse = (k: Kude, el: HTMLElement) => {
    const oli = valitut.includes(k.id);
    if (!toimet.vaihdaKude(k.id)) {
      kunTaynna();
      return;
    }
    if (oli) {
      setNimi(null);
      return;
    }
    const j = juuri.current!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const teksti = k.v ? `${k.v} · ${k.n}` : k.n;
    const puoli = Math.min(j.width / 2 - 6, teksti.length * 3.6 + 16);
    setNimi({
      teksti,
      x: Math.min(j.width - puoli - 2, Math.max(puoli + 2, r.left + r.width / 2 - j.left)),
      y: r.top - j.top,
      n: Date.now(),
    });
  };

  const nuoli = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = { ArrowRight: RIVEJA, ArrowLeft: -RIVEJA, ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const i = Math.min(kuteet.length - 1, Math.max(0, kohdistus + d));
    setKohdistus(i);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('.kerapaikka')[i]?.focus();
  };

  return (
    <div className="hylly" ref={juuri}>
      <div className="lajit" role="tablist" aria-label="Kuteen laji">
        {LAJIT.map((l) => (
          <button key={l.id} role="tab" aria-selected={l.id === laji} onClick={() => toimet.laji(l.id)}>
            {l.nimi}
          </button>
        ))}
      </div>
      <div className="hylly-vieritin" ref={vieritin} onKeyDown={nuoli}>
        <div className="hylly-ruudukko" style={{ ['--rivit' as string]: RIVEJA }}>
          {kuteet.map((k, i) => {
            const valittu = valitut.includes(k.id);
            return (
              <button
                key={k.id}
                className="kerapaikka"
                aria-pressed={valittu}
                aria-label={kuteenNimi(k)}
                title={kuteenNimi(k)}
                tabIndex={i === kohdistus ? 0 : -1}
                onFocus={() => setKohdistus(i)}
                onClick={(e) => valitse(k, e.currentTarget)}
              >
                <Kera kude={k} />
              </button>
            );
          })}
        </div>
      </div>
      <Kirjo kuteet={kuteet} vieritin={vieritin} />
      {nimi && (
        <div key={nimi.n} className="kuteen-nimi" style={{ left: nimi.x, top: nimi.y }} role="status">
          {nimi.teksti}
        </div>
      )}
    </div>
  );
}
