import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Reunat } from './nakyma/kamera';
import { toimet, useTila } from './tila';
import { Keramuoto } from './ui/Kera';
import { Vinosti, Ylhaalta } from './ui/kuvakkeet';
import { Lava } from './ui/Lava';
import { Mitta } from './ui/Mitta';
import { Telakka } from './ui/Telakka';

function Nakymat() {
  const nakyma = useTila((t) => t.nakyma);
  const vapaa = useTila((t) => t.vapaa);
  const kolmiulotteinen = useTila((t) => t.kolmiulotteinen);
  if (!kolmiulotteinen) return null;
  return (
    <div className="nakymat lasi" role="group" aria-label="Näkymä">
      <button
        aria-pressed={nakyma === 'kulma' && !vapaa}
        aria-label="Katso vinosti"
        title="Katso vinosti"
        onClick={() => toimet.nakyma('kulma')}
      >
        <Vinosti />
      </button>
      <button
        aria-pressed={nakyma === 'paalta' && !vapaa}
        aria-label="Katso ylhäältä"
        title="Katso ylhäältä"
        onClick={() => toimet.nakyma('paalta')}
      >
        <Ylhaalta />
      </button>
    </div>
  );
}

/** Sama ehto kuin tyylien matalan vaakanäytön asettelussa. */
const MATALA = '(orientation: landscape) and (max-height: 560px)';

export function App() {
  const juuri = useRef<HTMLDivElement>(null);
  const yla = useRef<HTMLDivElement>(null);
  const ala = useRef<HTMLDivElement>(null);
  const [reunat, setReunat] = useState<Reunat>({ yla: 68, ala: 190, vasen: 0, oikea: 0 });

  // Näyttämö sovittaa maton siihen tilaan, jonka käyttöliittymä jättää vapaaksi.
  useLayoutEffect(() => {
    // matalalla vaakanäytöllä valinnat ovat oikeassa reunassa (ks. styles.css)
    const matala = window.matchMedia(MATALA);
    const mittaa = () => {
      if (!yla.current || !ala.current) return;
      // asettelun mitat: avautumisliikkeen aikainen skaalaus ei vaikuta niihin
      const uusi = matala.matches
        ? { yla: yla.current.offsetHeight, ala: 0, vasen: 0, oikea: ala.current.offsetWidth }
        : { yla: yla.current.offsetHeight, ala: ala.current.offsetHeight, vasen: 0, oikea: 0 };
      setReunat((r) => (r.yla === uusi.yla && r.ala === uusi.ala && r.oikea === uusi.oikea ? r : uusi));
    };
    const ro = new ResizeObserver(mittaa);
    ro.observe(juuri.current!);
    ro.observe(yla.current!);
    ro.observe(ala.current!);
    matala.addEventListener('change', mittaa);
    mittaa();
    return () => {
      ro.disconnect();
      matala.removeEventListener('change', mittaa);
    };
  }, []);

  useEffect(() => {
    const nappain = (e: KeyboardEvent) => e.key === 'Escape' && toimet.sulje();
    window.addEventListener('keydown', nappain);
    return () => window.removeEventListener('keydown', nappain);
  }, []);

  return (
    <div className="sovellus" ref={juuri}>
      <Keramuoto />
      <Lava reunat={reunat} />
      <div className="yla" ref={yla}>
        <Mitta />
        <Nakymat />
      </div>
      <div className="ala" ref={ala}>
        <Telakka />
      </div>
    </div>
  );
}
