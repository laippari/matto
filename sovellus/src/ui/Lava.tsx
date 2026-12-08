// Lava: 3D-näyttämö React-komponenttina.
import { useEffect, useMemo, useRef, useState } from 'react';
import { KUDE, LOIMI, type Kude } from '../kuteet';
import { kudo, piirraPienoiskuva, type Kudos } from '../malli/kudonta';
import type { Reunat } from '../nakyma/kamera';
import { Nayttamo } from '../nakyma/nayttamo';
import { siemen, toimet, useTila } from '../tila';

/** Jos 3D ei ole käytettävissä, matto näytetään suoraan ylhäältä piirrettynä. */
function Tasokuva({ kudos, reunat }: { kudos: Kudos; reunat: Reunat }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [koko, setKoko] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const mittaa = () => {
      const tilaW = window.innerWidth - reunat.vasen - reunat.oikea - 48;
      const tilaH = window.innerHeight - reunat.yla - reunat.ala - 48;
      const k = Math.min(tilaW / kudos.leveys, tilaH / kudos.pituus);
      setKoko({ w: Math.max(20, Math.round(kudos.leveys * k)), h: Math.max(20, Math.round(kudos.pituus * k)) });
    };
    mittaa();
    window.addEventListener('resize', mittaa);
    return () => window.removeEventListener('resize', mittaa);
  }, [kudos.leveys, kudos.pituus, reunat]);

  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (c && ctx && koko.w) piirraPienoiskuva(ctx, kudos, c.width, c.height);
  }, [kudos, koko]);

  return (
    <div className="tasokuva" style={{ padding: `${reunat.yla}px ${reunat.oikea}px ${reunat.ala}px ${reunat.vasen}px` }}>
      <canvas ref={ref} width={koko.w} height={koko.h} style={{ width: koko.w, height: koko.h }} />
    </div>
  );
}

export function Lava({ reunat }: { reunat: Reunat }) {
  const kehys = useRef<HTMLDivElement>(null);
  const nayttamo = useRef<Nayttamo | null>(null);
  const [tuettu, setTuettu] = useState(true);
  const s = useTila((t) => t.s);
  const nakyma = useTila((t) => t.nakyma);
  const kotiin = useTila((t) => t.kotiin);
  const eka = useRef(true);

  const loimi = LOIMI.get(s.loimi)?.c ?? '#e4dac2';
  const kudos = useMemo(
    () =>
      kudo({
        kuteet: s.kuteet.map((id) => KUDE.get(id)).filter((k): k is Kude => !!k),
        loimi,
        leveys: s.leveys,
        pituus: s.pituus,
        tyyli: s.tyyli,
        siemen: siemen(s.tyyli, s.kierros),
      }),
    [s, loimi],
  );

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Matto kolmiulotteisena. Kierrä vetämällä tai nuolinäppäimillä.');
    kehys.current!.appendChild(canvas);
    try {
      nayttamo.current = new Nayttamo(canvas, {
        vapaa: toimet.vapaa,
        napautus: toimet.napautus,
        rauhallinen: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
    } catch {
      canvas.remove();
      setTuettu(false);
      toimet.ilman3d();
      return;
    }
    if (import.meta.env.DEV) (window as unknown as { n: Nayttamo }).n = nayttamo.current;
    return () => {
      nayttamo.current?.tuhoa();
      nayttamo.current = null;
      canvas.remove();
    };
  }, []);

  useEffect(() => {
    nayttamo.current?.asetaReunat(reunat);
  }, [reunat]);

  useEffect(() => {
    nayttamo.current?.asetaKudos(kudos, loimi);
  }, [kudos, loimi]);

  useEffect(() => {
    if (eka.current) {
      eka.current = false;
      return;
    }
    nayttamo.current?.asetaNakyma(nakyma);
  }, [nakyma, kotiin]);

  return (
    <div className="lava" ref={kehys}>
      {!tuettu && <Tasokuva kudos={kudos} reunat={reunat} />}
    </div>
  );
}
