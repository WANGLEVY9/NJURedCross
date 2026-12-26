import type { ReactNode } from 'react';

/** Original ink drawing of the Drum Tower campus. Keep the illustration
 * decorative and inherit the active theme, including the high contrast mode. */
function RoofWing({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <g transform={mirrored ? 'translate(840 0) scale(-1 1)' : undefined}>
      <path d="M397 130H240Q225 151 203 147L224 157V248H398M225 160H396M221 164H398M222 199H392M221 203H392M216 238H392M218 243H398M226 166V236M231 168V237" />
      <path d="M395 111H249L245 108Q240 113 237 108Q226 127 203 131L196 127Q200 135 212 139H390M200 133H388M247 114H394M213 142H395M219 151H397M218 154H395" />
      <path d="M216 144H388V154H222Z" fill="currentColor" opacity=".32" />
      <path d="M219 127Q240 121 240 110M235 127L248 117H392M206 133l5 4h178M225 145V132M245 146V133" />
      {Array.from({ length: 29 }, (_, i) => (
        <path key={i} d="M0 0q-3 9-12 15h3q8-6 11-15M-6 26v8h4v-8" transform={`translate(${252+i*5} 117)`} />
      ))}
      {[0,1,2,3,4].map(i => (
        <g key={i} transform={`translate(${239+i*28.5} 169)`}>
          {[0,36].map(j => (
            <g key={j} transform={`translate(0 ${j})`}>
              <path d="M-2 0H20M-2 2H21M0 4V26H18V4ZM3 5V25M10 4V25M16 4V25M3 10H16M1 15H18M3 20H16M-1 27H20M-2 29H21" />
              <path d="M3 5H16V26H3Z" fill="currentColor" opacity=".26" />
            </g>
          ))}
          <path d="M23-8V67M25-7V70M20 15H23M22 36H27M20 50H23M2 75V79H18V75M3 76H17" />
        </g>
      ))}
    </g>
  );
}

function CampusTree({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-4 5Q-2-63-4-105L-2-149L1-92L2-64L4 6M-7 2L-3-36M-2-44L-13-68L-2-49ZM0-71L12-88L1-75" />
      {[0,1,2,3,4,5,6].map(i => (
        <g key={i} transform={`translate(${i%2?-3:2} ${i*15-145}) scale(${0.28+i*.14} ${.45+i*.07})`}>
          <path d="M0-10Q4-3 14-3L12 0L21 3L19 5Q35 7 39 12L35 13L48 15L44 16L51 21L37 18L38 21L30 18L29 20L15 14L18 17L-2 9L-15 14L-15 12L-33 19L-30 16L-56 22L-50 18L-55 17L-34 11L-44 10L-28 6L-31 5L-12 0L-14-2Z" />
          <path d="M-54 22L-3 2L38 16L0 6L-14 11L-10 7M-35 12L-12 6L-8 0L14 4L29 10M-24 12L0 6L17 14L20 15M-8 12L-11 8L-18 14M25 10L24 15L20 13" />
        </g>
      ))}
    </g>
  );
}

export function CampusSketch() {
  return (
    <svg viewBox="0 0 840 274" fill="none" className="home-campus" aria-hidden="true" stroke="currentColor" strokeWidth="1.36" strokeLinejoin="round" strokeLinecap="round">
      <path d="M19 250Q123 243 285 249H722M4 259L331 256H553L817 258M95 265H293M315 261H622M41 269L178 267M578 266L780 265M355 269H500" />
      <path d="M64 173H178Q205 169 187 165H162Q156 154 131 158C120 141 83 141 81 158Q46 160 51 170H34M571 87H726M622 82H685Q670 79 663 80Q656 73 647 76Q639 65 624 69Q612 70 606 78Q593 76 578 83H531M341 57H305Q298 53 291 55Q283 47 264 52Q256 49 249 54L221 56M340 62H251M310 65H195" />
      <path d="M295 90q9-3 14 3q3-8 12-9M333 73q6-2 9 2q2-5 8-6M569 46q-8-2-11 4q-5-5-10-4M591 54q-6-2-9 3q-5-4-10-2" strokeWidth="2" />
      <CampusTree x={215} y={245} size={.84} />
      <CampusTree x={638} y={246} size={.98} />
      <RoofWing /><RoofWing mirrored />
      <path d="M382 248V48H458V248M378 57H462M380 60H459M381 64H460M382 72H458M380 107H460M380 111H460M381 144H459M381 146H459M385 112V244M455 112V244M380 178H458M380 185H458M382 190H458M380 238H462M373 252H465M378 248H463" />
      <path d="M421 3V15M418 12L420 6L423 13L420 17ZM413 15Q416 13 420 17Q425 13 428 15Q459 43 482 28L480 35Q466 53 420 49Q375 53 360 35L358 28Q381 43 413 15ZM362 34Q395 52 420 18Q450 51 479 34M369 44Q420 60 471 44L462 50H378ZM373 51H467M377 54H463M390 35L415 18L394 43M450 35L425 18L446 43M403 45L418 21L415 44M437 45L422 21L425 44M420 25V46M394 44L419 19L446 43M376 38L381 43M465 37L458 43" />
      <path d="M373 49H467L460 63H380Z" fill="currentColor" opacity=".25" />
      {[390,412,434].map(x=><path key={x} transform={`translate(${x} 76)`} d="M-1 0H18M0 2H16V26H0ZM3 3V25M8 4V25M14 4V25M2 11H15M1 16H16M2 21H15M-2 27H18" />)}
      {[117,151].map(y=><path key={y} transform={`translate(411 ${y})`} d="M-1 0H19M1 2V24H17V2ZM3 2V24M9 2V24M15 2V24M1 7H17M2 11H16M1 14H17M3 19H16M-2 24H20" />)}
      <path d="M389 170H451V184H389ZM386 185H454M388 188H453M391 189L399 198L405 189M435 189L441 198L449 189M401 244V219A19 19 0 0 1 439 219V244M405 244V220A15 15 0 0 1 435 220V244M410 242V220H430V242M420 221V243M414 224V238M426 224V238M405 216H435M396 244H443M406 219H434M420 201V215M410 206L416 215M430 206L424 215" />
      {Array.from({ length: 13 },(_,i)=><path key={i} transform={`translate(${392+i*4.6} 171)`} d="M0 1V11M2 4V11M1-111v5" />)}
      <CampusTree x={178} y={249} size={1.24} />
      <CampusTree x={107} y={247} size={.52} />
      <CampusTree x={246} y={247} size={.44} />
      <CampusTree x={692} y={248} size={1.15} />
      <CampusTree x={609} y={251} size={.79} />
      <CampusTree x={766} y={250} size={.61} />
      <path d="M26 245Q21 239 44 237Q47 226 59 229Q80 209 85 239Q106 225 117 239Q119 217 136 222Q147 209 151 219M250 242Q254 231 273 237Q286 226 301 240Q300 223 319 232Q339 204 350 229Q358 225 369 238M493 244Q495 230 515 237Q519 221 541 230Q558 242 570 235Q585 230 597 240M73 254H211M646 253H772M423 266H269M431 262H371" />
    </svg>
  );
}

/** A paper bird with a brush line that points toward the photo, not a control. */
export function PaperFlight() {
  return (
    <svg className="home-flight" viewBox="0 0 304 144" fill="none" aria-hidden="true">
      <path d="M2 139C52 132 96 115 110 91C127 62 96 43 80 64C63 87 110 128 162 99Q182 87 195 65" stroke="currentColor" strokeWidth="1.7" strokeDasharray="6 6" strokeLinecap="round" />
      <g className="home-flight__bird" transform="translate(169 5)">
        <path d="M49 48L55 11L86 56L71 70Z" fill="var(--action-primary-hover)" />
        <path d="M34 56L1 32L64 47L86 70Z" fill="var(--action-primary)" />
        <path d="M40 57L17 8L67 49L83 69Z" fill="var(--brand-crimson)" />
        <path d="M17 8L65 54L83 69L40 57Z" fill="var(--action-primary)" />
        <path d="M26 36L47 69L85 72L66 54Z" fill="var(--action-primary-hover)" />
        <path d="M47 69L63 48L85 72L58 85Z" fill="var(--brand-crimson)" />
        <path d="M63 48L115 0L86 68L58 85Z" fill="var(--bird-face)" />
        <path d="M63 48L115 0L58 85Z" fill="var(--brand-crimson)" />
        <path d="M60 82L111 12L86 68Z" fill="var(--action-primary)" />
        <path d="M58 85L89 62L109 39L123 41L132 49L115 46L89 74Z" fill="var(--action-primary-hover)" />
        <path d="M109 39L115 46L132 49L121 40Z" fill="var(--brand-crimson)" />
        <path d="M1 32L64 54L58 85M17 8L63 49L115 0M47 69L63 48M115 0L58 85L109 39L115 46" stroke="var(--text-on-accent)" strokeOpacity=".55" strokeWidth=".8" />
      </g>
    </svg>
  );
}

export function InkStroke() {
  return (
    <svg viewBox="0 0 204 20" preserveAspectRatio="none" aria-hidden="true">
      <path fill="currentColor" d="M4 12C30 5 100-2 179 6L198 10C148 5 69 6 10 17L3 16L9 14L1 16Z"/>
      <path d="M21 15Q106 2 201 13M50 8Q94 2 160 6" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.1" />
    </svg>
  );
}

// Decorative postal cancellation. No official stamp or signature.
export function Postmark() {
  return (
    <svg aria-hidden="true" className="home-postmark" viewBox="0 0 164 122" fill="none">
      <defs>
        <path id="campus-arc-upper" d="M64 61a40 40 0 0 1 80 0"/>
        <path id="campus-arc-lower" d="M57 62a47 47 0 0 0 94 0"/>
      </defs>
      <g stroke="currentColor" strokeLinejoin="round">
        <circle cx="104" cy="61" r="58" fill="var(--journal-paper)" stroke="none" />
        <circle cx="104" cy="61" r="54.5" strokeWidth="1.8" />
        <circle cx="104" cy="61" r="51.7" strokeWidth=".75" />
        <circle cx="104" cy="61" r="35.2" strokeWidth="1.5" />
        <path d="M79 74H129M82 72V58H97V73H111V58H126V72M77 57Q83 58 85 52H97M111 52H123Q125 58 131 57M77 57L82 60H97M111 60H126L131 57M97 58V44H111V58M92 43Q99 43 104 34Q109 43 116 43L112 46H96ZM101 49V53M104 49V53M107 49V53M103 56H105M103 59H105M101 71V66Q104 61 107 66V71M85 63V67M89 63V67M93 63V67M115 63V67M119 63V67M123 63V67M90 78H118M98 82H110" strokeWidth="1.65" strokeLinecap="round" />
        {[46,52,58,64,70].map(y=><path key={y} d={`M1 ${y}q14 8 28 1t27 1`} strokeWidth="1.6" />)}
      </g>
      <g fill="currentColor" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="bold">
        <text fontSize="11.8" letterSpacing="2.5"><textPath href="#campus-arc-upper" startOffset="50%">NJU RED CROSS</textPath></text>
        <text fontSize="11" letterSpacing="3.1"><textPath href="#campus-arc-lower" startOffset="50%">NANJING</textPath></text>
        <circle cx="146" cy="68" r="2.4"/><circle cx="64" cy="73" r="2.4"/>
      </g>
    </svg>
  );
}

function PaperIcon({ children }: { children: ReactNode }) {
  return (
    <svg focusable="false" aria-hidden="true" className="home-action-art" viewBox="0 0 72 72" strokeLinejoin="round" strokeLinecap="round" fill="none">
      <ellipse cx="37" cy="61.5" rx="26" ry="2.5" fill="var(--shadow-ink)" />
      <g className="home-action-art__object">{children}</g>
    </svg>
  );
}

export function GameIcon() {
  return (
    <PaperIcon>
      <g transform="rotate(14 46 28)">
        <rect x="31" y="8" width="30" height="42" rx="4" fill="var(--art-red)" />
        <rect x="34" y="11" width="24" height="36" rx="2" stroke="var(--art-light)" strokeWidth="1.3" />
        <path d="M46 17L54 27L46 37L38 27Z" fill="var(--art-light)" />
      </g>
      <g stroke="var(--art-light)" strokeWidth="1.4">
        <path d="M8 32L26 22L46 30L27 41Z" fill="var(--art-lining)" />
        <path d="M8 32L27 41V63L8 54Z" fill="var(--art-red)" />
        <path d="M27 41L46 30V52L27 63Z" fill="var(--art-shadow)" />
      </g>
      <g fill="var(--art-light)">
        <ellipse cx="27" cy="31" rx="4.8" ry="2.8" />
        <ellipse cx="14" cy="41" rx="2" ry="2.6" /><ellipse cx="21" cy="54" rx="2" ry="2.6" />
        <ellipse cx="32" cy="54" rx="2" ry="2.6" /><ellipse cx="37" cy="46" rx="2" ry="2.6" /><ellipse cx="42" cy="38" rx="2" ry="2.6" />
      </g>
    </PaperIcon>
  );
}

export function RegistrationIcon() {
  return (
    <PaperIcon>
      <g transform="rotate(-9 31 33)">
        <path d="M14 13H47Q51 13 51 17V55Q51 59 47 59H14Q10 59 10 55V17Q10 13 14 13" fill="var(--art-shadow)" />
        <rect x="10" y="11" width="40" height="45" rx="4" fill="var(--art-red)" />
        <rect x="13" y="15" width="34" height="38" rx="2" fill="var(--art-sheet)" />
        <path d="M21 17V10H26A5 5 0 0 1 36 10H41V17Z" fill="var(--art-shadow)" />
        <circle cx="31" cy="10" r="2" fill="var(--art-sheet)"/>
        <path d="M19 26H34M19 33H40M19 40H31" stroke="var(--art-red)" strokeWidth="2.1" />
      </g>
      <circle cx="48" cy="43" r="12.4" fill="var(--art-lining)" stroke="var(--art-shadow)" strokeWidth="3" />
      <path d="M57 53L64 60" stroke="var(--art-shadow)" strokeWidth="5.5" />
      <path d="M42 43L47 47L54 39" stroke="var(--art-red)" strokeWidth="3"/>
    </PaperIcon>
  );
}

export function KitIcon() {
  return (
    <PaperIcon>
      <path d="M10 25L36 14L61 24L36 38Z" fill="var(--art-light)" />
      <path d="M10 25L36 36V62L10 50Z" fill="var(--art-red)" />
      <path d="M36 36L61 24V50L36 62Z" fill="var(--art-shadow)" />
      <path d="M45 17L20 29V40L26 43V32L51 20Z" fill="var(--art-sheet)" />
      <path d="M21 20L46 31V42L52 39V28L27 17Z" fill="var(--art-lining)" />
      <path d="M10 25L36 36L61 24M36 36V62" stroke="var(--art-sheet)" strokeOpacity=".65" />
      <path d="M14 45L27 51M14 49L21 52" stroke="var(--art-sheet)" strokeWidth="1.5" />
      <path d="M51 8Q52 13 57 14Q52 15 51 20Q50 15 45 14Q50 13 51 8M61 15Q62 18 65 19Q62 19 61 23Q60 19 57 19Q60 18 61 15" fill="var(--art-red)" />
    </PaperIcon>
  );
}

export function LetterIcon() {
  return (
    <PaperIcon>
      <path d="M8 30L33 11Q36 9 39 11L63 30V56H8Z" fill="var(--art-shadow)" />
      <g transform="rotate(8 38 26)">
        <rect x="18" y="13" width="34" height="34" rx="2" fill="var(--art-light)" />
        <rect x="20" y="11" width="34" height="34" rx="2" fill="var(--art-sheet)" />
        <path d="M25 20H43M25 26H40M25 32H36" stroke="var(--art-red)" strokeWidth="1.8"/>
      </g>
      <path d="M8 30L35 46L63 30V55Q63 59 59 59H12Q8 59 8 55Z" fill="var(--art-light)" />
      <path d="M8 57L33 40Q36 38 39 40L63 57Q62 59 59 59H11Q9 59 8 57Z" fill="var(--art-red)" />
      <path d="M8 56L33 39Q36 37 39 39L63 56" stroke="var(--art-sheet)" />
      <path d="M42 33L57 8L64 12L48 37L40 41Z" fill="var(--art-shadow)" />
      <path d="M42 33L57 8L61 10L45 35Z" fill="var(--art-red)" />
      <path d="M42 33L48 37L40 41Z" fill="var(--art-lining)" />
      <path d="M55 12L61 16" stroke="var(--art-sheet)" strokeWidth="2" />
    </PaperIcon>
  );
}

export function PhotosIcon() {
  return (
    <PaperIcon>
      <g transform="rotate(-13 36 37)">
        <rect x="9" y="13" width="42" height="42" rx="3" fill="var(--art-shadow)" />
        <rect x="12" y="16" width="36" height="30" rx="1" fill="var(--art-light)" />
      </g>
      <g transform="rotate(10 39 38)">
        <rect x="18" y="18" width="42" height="41" rx="3" fill="var(--art-lining)" stroke="var(--art-light)" strokeWidth="1.5" />
        <rect x="21" y="21" width="36" height="28" rx="1" fill="var(--art-sheet)" />
        <circle cx="45" cy="29" r="4.5" fill="var(--art-light)" />
        <path d="M21 43L32 30L48 49H21Z" fill="var(--art-shadow)" />
        <path d="M28 49L46 35L57 43V49Z" fill="var(--art-red)" />
        <path d="M34 54H44" stroke="var(--art-red)" strokeWidth="1.7"/>
      </g>
      <path d="M56 6Q58 14 65 15Q58 16 56 24Q55 16 47 15Q55 14 56 6" fill="var(--art-red)" />
    </PaperIcon>
  );
}
