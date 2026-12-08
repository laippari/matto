// Vaakavieritys hiirellä: kosketusnäytöllä selain vierittää itse, mutta
// hiirellä riviä pitää voida vetää ja rullata.
import { useEffect, type RefObject } from 'react';

/**
 * @param askel jos annettu (kuvapisteinä), vieritys etenee pykälittäin
 */
export function useHiiriveto(ref: RefObject<HTMLElement | null>, askel = 0) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let alku: { x: number; vasen: number; id: number } | null = null;
    let vedetty = false;
    let kertyma = 0;

    const kohdista = (x: number) => (askel ? Math.round(x / askel) * askel : x);

    const alas = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      alku = { x: e.clientX, vasen: el.scrollLeft, id: e.pointerId };
      vedetty = false;
    };
    const liike = (e: PointerEvent) => {
      if (!alku || e.pointerId !== alku.id) return;
      const dx = e.clientX - alku.x;
      if (!vedetty) {
        if (Math.abs(dx) < 5) return;
        vedetty = true;
        el.setPointerCapture(e.pointerId);
        el.classList.add('vedossa');
      }
      el.scrollLeft = kohdista(alku.vasen - dx);
    };
    const ylos = (e: PointerEvent) => {
      if (!alku || e.pointerId !== alku.id) return;
      alku = null;
      el.classList.remove('vedossa');
    };
    // Vedon päättävä napsautus ei saa valita mitään.
    const napsautus = (e: MouseEvent) => {
      if (!vedetty) return;
      vedetty = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const rulla = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      const d = e.deltaY * (e.deltaMode === 1 ? 32 : 1);
      if (!askel) {
        el.scrollLeft += d;
        return;
      }
      kertyma += d;
      const pykalia = Math.trunc(kertyma / askel);
      if (pykalia) {
        kertyma -= pykalia * askel;
        el.scrollLeft = kohdista(el.scrollLeft) + pykalia * askel;
      }
    };

    el.addEventListener('pointerdown', alas);
    el.addEventListener('pointermove', liike);
    el.addEventListener('pointerup', ylos);
    el.addEventListener('pointercancel', ylos);
    el.addEventListener('click', napsautus, true);
    el.addEventListener('wheel', rulla, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', alas);
      el.removeEventListener('pointermove', liike);
      el.removeEventListener('pointerup', ylos);
      el.removeEventListener('pointercancel', ylos);
      el.removeEventListener('click', napsautus, true);
      el.removeEventListener('wheel', rulla);
      el.classList.remove('vedossa');
    };
  }, [ref, askel]);
}
