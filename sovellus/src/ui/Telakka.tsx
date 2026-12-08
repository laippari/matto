// Telakka: maton kuteet ja loimi. Plussasta aukeaa kudehylly.
import { useEffect, useRef, useState } from 'react';
import { KAUPAT, KUDE, LOIMET, LOIMI, type Kude } from '../kuteet';
import { toimet, useTila } from '../tila';
import { Hylly } from './Hylly';
import { Kera, kuteenNimi } from './Kera';
import { Kauppaan, Loimilangat, Plus, Roska } from './kuvakkeet';
import { Muunnelmat } from './Muunnelmat';

const hinta = (k: Kude) => (k.h ? [`${k.h.toFixed(2).replace('.', ',')} €`, k.e].filter(Boolean).join(' / ') : null);

/** Kuteen tiedot: väri, tuote, kauppa ja hinta. Tästä kuteen voi myös poistaa. */
function Kurkistus({ kude }: { kude: Kude }) {
  const rivi = [KAUPAT[kude.k], hinta(kude)].filter(Boolean).join(' · ');
  return (
    <div className="kurkistus lasi nousu" role="group" aria-label={kuteenNimi(kude)}>
      <Kera kude={kude} />
      <div className="kurkistus-teksti">
        <strong>
          <b>{kude.v ?? kude.n}</b>
          {kude.v ? <em>{kude.n}</em> : null}
        </strong>
        <span>{rivi}</span>
      </div>
      <a
        className="pyorea"
        href={kude.u}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Avaa kaupassa: ${KAUPAT[kude.k]}`}
        title={`Avaa kaupassa: ${KAUPAT[kude.k]}`}
      >
        <Kauppaan />
      </a>
      <button className="pyorea" onClick={() => toimet.poistaKude(kude.id)} aria-label="Poista matosta" title="Poista matosta">
        <Roska />
      </button>
    </div>
  );
}

function Loimivalinta() {
  const loimi = useTila((t) => t.s.loimi);
  return (
    <div className="loimet lasi nousu" role="radiogroup" aria-label="Loimen väri">
      {LOIMET.map((l) => (
        <button
          key={l.id}
          role="radio"
          aria-checked={l.id === loimi}
          aria-label={l.nimi}
          title={l.nimi}
          onClick={() => toimet.loimi(l.id)}
        >
          <Loimilangat vari={l.c} />
        </button>
      ))}
    </div>
  );
}

export function Telakka() {
  const kuteet = useTila((t) => t.s.kuteet);
  const loimi = useTila((t) => t.s.loimi);
  const paneeli = useTila((t) => t.paneeli);
  const kurkistus = useTila((t) => t.kurkistus);
  const auki = paneeli === 'hylly';
  /** Hylly luodaan vasta ensimmäisellä avauksella ja pidetään sen jälkeen tallessa. */
  const [avattu, setAvattu] = useState(false);
  const [taynna, setTaynna] = useState(false);
  const esilla = kurkistus ? KUDE.get(kurkistus) : undefined;
  const hylly = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (auki) setAvattu(true);
  }, [auki]);

  // suljettu hylly ei saa ottaa kohdistusta
  useEffect(() => {
    const el = hylly.current;
    if (el) el.inert = !auki;
  }, [auki, avattu]);

  return (
    <>
      <div className="kaista">
        {esilla ? (
          <Kurkistus key={esilla.id} kude={esilla} />
        ) : paneeli === 'loimi' ? (
          <Loimivalinta />
        ) : auki ? null : (
          <Muunnelmat />
        )}
      </div>
      <div className={auki ? 'telakka lasi auki' : 'telakka lasi'}>
        <div className="telakka-rivi">
          <button
            className="loimi-nappi"
            aria-label={`Loimen väri: ${LOIMI.get(loimi)?.nimi ?? ''}`}
            title="Loimen väri"
            aria-expanded={paneeli === 'loimi'}
            onClick={() => toimet.paneeli('loimi')}
          >
            <Loimilangat vari={LOIMI.get(loimi)?.c ?? '#e4dac2'} />
          </button>
          <div
            className={taynna ? 'valitut taynna' : 'valitut'}
            data-n={kuteet.length}
            onAnimationEnd={(e) => e.target === e.currentTarget && setTaynna(false)}
          >
            {kuteet.map((id) => {
              const k = KUDE.get(id);
              if (!k) return null;
              return (
                <button
                  key={id}
                  className="valittu"
                  aria-label={kuteenNimi(k)}
                  title={kuteenNimi(k)}
                  aria-expanded={kurkistus === id}
                  onClick={() => toimet.kurkista(id)}
                >
                  <Kera kude={k} />
                </button>
              );
            })}
          </div>
          <button
            className={kuteet.length === 0 && !auki ? 'lisaa kutsu' : 'lisaa'}
            aria-label={auki ? 'Sulje kudehylly' : 'Valitse kuteet'}
            title={auki ? 'Sulje' : 'Valitse kuteet'}
            aria-expanded={auki}
            onClick={() => toimet.paneeli('hylly')}
          >
            <Plus />
          </button>
        </div>
        <div className="hylly-kehys" ref={hylly}>
          <div>{avattu && <Hylly kunTaynna={() => setTaynna(true)} />}</div>
        </div>
      </div>
    </>
  );
}
