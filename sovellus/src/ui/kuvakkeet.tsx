// Kuvakkeet: 24 × 24, pyöreäpäinen viiva.
import type { ReactNode } from 'react';

const Kuvake = ({ children, koko = 24 }: { children: ReactNode; koko?: number }) => (
  <svg
    width={koko}
    height={koko}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const Plus = () => (
  <Kuvake>
    <path d="M12 5v14M5 12h14" />
  </Kuvake>
);

export const Noppa = () => (
  <Kuvake>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
    <g fill="currentColor" stroke="none">
      <circle cx="8.4" cy="8.4" r="1.35" />
      <circle cx="15.6" cy="8.4" r="1.35" />
      <circle cx="12" cy="12" r="1.35" />
      <circle cx="8.4" cy="15.6" r="1.35" />
      <circle cx="15.6" cy="15.6" r="1.35" />
    </g>
  </Kuvake>
);

export const Roska = () => (
  <Kuvake koko={22}>
    <path d="M4.5 7h15M9.5 7V4.8h5V7M6.8 7l.9 12.2h8.6L17.2 7M10.2 10.5v5.5M13.8 10.5v5.5" />
  </Kuvake>
);

export const Kauppaan = () => (
  <Kuvake koko={22}>
    <path d="M13.5 4.5h6v6M19.5 4.5l-8.5 8.5M10 6.5H5.5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V14" />
  </Kuvake>
);

/** Matto vinosti katsottuna. */
export const Vinosti = () => (
  <Kuvake>
    <path d="M9.2 5.5h10.3l-4.7 13H4.5z" />
    <path d="M7.6 10h10.3M6.1 14h10.3" strokeWidth="1.5" />
  </Kuvake>
);

/** Matto suoraan ylhäältä. */
export const Ylhaalta = () => (
  <Kuvake>
    <rect x="6.5" y="3.5" width="11" height="17" rx="1.6" />
    <path d="M6.5 9h11M6.5 15h11" strokeWidth="1.5" />
  </Kuvake>
);

export const Leveyssuunta = () => (
  <Kuvake koko={20}>
    <path d="M3.5 12h17M7 8.5 3.5 12 7 15.5M17 8.5l3.5 3.5-3.5 3.5" />
  </Kuvake>
);

export const Pituussuunta = () => (
  <Kuvake koko={20}>
    <path d="M12 3.5v17M8.5 7 12 3.5 15.5 7M8.5 17l3.5 3.5 3.5-3.5" />
  </Kuvake>
);

/** Loimi: langat ja solmut maton päässä, loimen omalla värillä. */
export const Loimilangat = ({ vari }: { vari: string }) => (
  <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
    <circle cx="15" cy="15" r="14" fill={vari} />
    <circle cx="15" cy="15" r="13.5" fill="none" stroke="rgba(28,36,51,.16)" />
    <g stroke="rgba(28,36,51,.34)" strokeWidth="1.2" strokeLinecap="round" fill="none">
      <path d="M9 4.6v20.8M13 2.9v24.2M17 2.9v24.2M21 4.6v20.8" />
    </g>
    <g stroke="rgba(255,255,255,.5)" strokeWidth="1" strokeLinecap="round" fill="none">
      <path d="M10.2 5.2v19.6M14.2 3.2v23.6M18.2 3.2v23.6M22.2 5.6v18.8" />
    </g>
  </svg>
);
