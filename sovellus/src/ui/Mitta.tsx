// Maton koko: luvut ylhäällä, ja niitä säädetään mittanauhaa vetämällä.
import { useLayoutEffect, useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { LEVEYS, PITUUS, toimet, useTila } from '../tila';
import { useHiiriveto } from './hiiriveto';
import { Leveyssuunta, Pituussuunta } from './kuvakkeet';

/** Mittanauhan mittakaava: kuvapistettä senttimetriä kohti. */
const PX = 6;

type NauhaProps = {
  nimi: string;
  kuvake: ReactNode;
  arvo: number;
  min: number;
  max: number;
  askel: number;
  kun: (arvo: number) => void;
};

function Nauha({ nimi, kuvake, arvo, min, max, askel, kun }: NauhaProps) {
  const ref = useRef<HTMLDivElement>(null);
  /** Arvo, jonka nauha itse viimeksi ilmoitti: sitä ei vieritetä takaisin. */
  const oma = useRef<number | null>(null);
  useHiiriveto(ref, askel * PX);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && oma.current !== arvo) {
      oma.current = arvo;
      el.scrollLeft = (arvo - min) * PX;
    }
  }, [arvo, min]);

  const vierita = () => {
    const el = ref.current;
    if (!el) return;
    const v = Math.min(max, Math.max(min, min + Math.round(el.scrollLeft / PX / askel) * askel));
    if (v !== oma.current) {
      oma.current = v;
      kun(v);
    }
  };

  const nappain = (e: KeyboardEvent) => {
    const suunta =
      e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    const v = e.key === 'Home' ? min : e.key === 'End' ? max : suunta ? arvo + suunta * askel : null;
    if (v === null) return;
    e.preventDefault();
    const uusi = Math.min(max, Math.max(min, v));
    oma.current = null;
    kun(uusi);
  };

  const luvut = useMemo(() => {
    const l: number[] = [];
    for (let v = Math.ceil(min / 10) * 10; v <= max; v += 10) l.push(v);
    return l;
  }, [min, max]);
  const pykalat = useMemo(() => {
    const l: number[] = [];
    for (let v = min; v <= max; v += askel) l.push(v);
    return l;
  }, [min, max, askel]);

  return (
    <div className="nauha">
      <span className="nauha-kuvake">{kuvake}</span>
      <div className="nauha-ikkuna">
        <div
          className="nauha-vieritin"
          ref={ref}
          onScroll={vierita}
          onKeyDown={nappain}
          role="slider"
          tabIndex={0}
          aria-label={nimi}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={arvo}
          aria-valuetext={`${arvo} cm`}
        >
          <div className="nauha-rata" style={{ width: `calc(100cqw + ${(max - min) * PX}px)` }}>
            {pykalat.map((v) => (
              <i key={v} style={{ left: `calc(50cqw + ${(v - min) * PX}px)` }} />
            ))}
            {luvut.map((v) => (
              <span key={v} style={{ left: `calc(50cqw + ${(v - min) * PX}px)` }}>
                {v}
              </span>
            ))}
          </div>
        </div>
        <div className="nauha-osoitin" />
      </div>
    </div>
  );
}

export function Mitta() {
  const leveys = useTila((t) => t.s.leveys);
  const pituus = useTila((t) => t.s.pituus);
  const auki = useTila((t) => t.paneeli === 'koko');
  return (
    <div className={auki ? 'mitta auki' : 'mitta'}>
      <button
        className="mitta-nappi lasi"
        onClick={() => toimet.paneeli('koko')}
        aria-expanded={auki}
        aria-label={`Maton koko ${leveys} × ${pituus} cm`}
      >
        <b>{leveys}</b>
        <i>×</i>
        <b>{pituus}</b>
        <small>cm</small>
      </button>
      {auki && (
        <div className="mitta-nauhat lasi">
          <Nauha
            nimi="Leveys"
            kuvake={<Leveyssuunta />}
            arvo={leveys}
            {...LEVEYS}
            kun={(v) => toimet.koko({ leveys: v })}
          />
          <Nauha
            nimi="Pituus"
            kuvake={<Pituussuunta />}
            arvo={pituus}
            {...PITUUS}
            kun={(v) => toimet.koko({ pituus: v })}
          />
        </div>
      )}
    </div>
  );
}
