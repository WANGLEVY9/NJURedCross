// Each stamp is decorative. Keep the illustrations local and share the paper
// and perforations so the four figures never depend on a separate image load.
const edge = 'M4 4'
  + 'h2a2 2 0 0 0 4 0h2'.repeat(10)
  + 'v2a2 2 0 0 0 0 4v2'.repeat(11)
  + 'h-2a2 2 0 0 0 -4 0h-2'.repeat(10)
  + 'v-2a2 2 0 0 0 0 -4v-2'.repeat(11) + 'Z';

const motifs = {
  calendar: (
    <g transform="rotate(-5 44 48)">
      <rect x="22" y="29" width="44" height="39" rx="4" fill="currentColor" />
      <rect x="24.5" y="39" width="39" height="26.5" rx="2" />
      <path d="M32 26v7m24-7v7" stroke="currentColor" strokeWidth="5" />
      <path d="M32 26v7m24-7v7" stroke="var(--stamp-paper)" strokeWidth="2" />
      <path d="M44 61c-6-4-11-8-11-12 0-6 7-8 11-3 4-5 11-3 11 3 0 4-5 8-11 12" fill="currentColor" />
    </g>
  ),
  ticket: (
    <g stroke="currentColor" strokeWidth="2.5">
      <rect x="23" y="30" width="40" height="29" rx="3" transform="rotate(13 43 45)" />
      <g transform="rotate(-16 44 49)">
        <path d="M20 34h48v10a5 5 0 0 0 0 10v10H20V54a5 5 0 0 0 0-10Z" />
        <path d="M54 35v28" strokeDasharray="2 4" strokeWidth="2" />
        <path d="m38 39 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" fill="currentColor" stroke="none" />
      </g>
    </g>
  ),
  volunteers: (
    <g>
      <path d="M44 38c-5-3-9-7-9-10 0-5 6-7 9-3 3-4 9-2 9 3 0 3-4 7-9 10" fill="currentColor" />
      <g fill="currentColor" opacity=".57">
        <circle cx="29" cy="43" r="6" />
        <circle cx="59" cy="43" r="6" />
        <path d="M18 62c1-15 21-15 22 0m8 0c1-15 21-15 22 0" />
      </g>
      <g fill="currentColor" stroke="var(--stamp-paper)" strokeWidth="2.4">
        <circle cx="44" cy="48" r="8" />
        <path d="M30 68c1-17 27-17 28 0Z" />
      </g>
    </g>
  ),
  parcel: (
    <g stroke="currentColor" strokeWidth="2.25">
      <path d="m44 25 23 11v24L44 71 21 60V36Z" />
      <path d="m44 48 23-12v24L44 71Z" fill="currentColor" fillOpacity=".22" />
      <path d="m21 36 23 12v23" fill="none" />
      <path d="m29 32 9-4 22 11v11l-8 4V43Z" fill="currentColor" stroke="none" />
      <path d="M32 60c-4-5-7-8-7-11 0-4 5-3 7 1 2-2 7 0 7 4 0 3-3 5-7 6" fill="currentColor" stroke="none" />
    </g>
  ),
};

export function ImpactStamp({ motif }: { motif: keyof typeof motifs }) {
  return (
    <svg className={`home-impact__stamp is-${motif}`} viewBox="0 0 88 96" aria-hidden="true"
      fill="var(--stamp-paper)" strokeLinecap="round" strokeLinejoin="round">
      <path d={edge} stroke="currentColor" strokeOpacity=".3" strokeWidth=".8" />
      <rect x="9" y="9" width="70" height="78" rx="1" fill="currentColor" />
      <rect x="12" y="12" width="64" height="72" fill="var(--stamp-paper)" fillOpacity=".88"
        stroke="var(--stamp-paper)" strokeWidth="1.3" />
      <g fill="currentColor">
        <path d="M20 18h18v1.3H20zm30 0h18v1.3H50zm-30 59h18v1.3H20zm30 0h18v1.3H50z" />
        <path d="m44 15 1.4 2.5 2.6 1.1-2.6 1.1L44 22l-1.4-2.3-2.6-1.1 2.6-1.1ZM44 74l4 4-4 3.5-4-3.5Z" />
      </g>
      {motifs[motif]}
    </svg>
  );
}
