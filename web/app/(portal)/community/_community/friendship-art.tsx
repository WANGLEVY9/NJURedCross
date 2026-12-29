/** Original paper illustrations. Form controls and consent remain in the program card. */
export function FriendshipArt({ morning }: { morning: boolean }) {
  if (morning) return (
    <svg aria-hidden="true" focusable="false" className="peer-art" viewBox="0 0 202 152" fill="none">
      <g transform="rotate(10 108 70)">
        <rect x="52" y="14" width="126" height="105" rx="4" fill="#ffdfd0"/>
        <rect x="58" y="20" width="114" height="84" rx="2" fill="#743453"/>
        <path d="M94 77Q132 61 172 74V104H94Z" fill="#552437"/>
        <path d="M132 31A18 18 0 1 0 154 54A22 22 0 0 1 132 31Z" fill="#fff4d9"/>
        <path d="M118 70Q133 66 151 69M128 74H138" stroke="#ffedd8" strokeLinecap="round"/>
        <path d="M107 28L109 33L114 35L109 37L107 42L105 37L100 35L105 33Z" fill="#fecc96"/>
        <circle cx="123" cy="46" r="1.5" fill="#fff7dd"/><circle cx="153" cy="34" r="1.6" fill="#fff7dd"/>
      </g>
      <g transform="rotate(-11 83 90)">
        <rect x="17" y="46" width="117" height="90" rx="4" fill="#fffaf2"/>
        <rect x="23" y="52" width="105" height="68" rx="1" fill="#ffd1b7"/>
        <path d="M25 73Q27 65 34 67Q39 57 50 61Q55 63 56 68Q64 65 69 73Z" fill="#fff0dc"/>
        <circle cx="77" cy="99" r="24" fill="#ff8562"/>
        <path d="M23 104Q37 92 59 98T92 99Q110 88 128 89V120H23Z" fill="#c83c48"/>
        <path d="M23 106Q33 103 48 108T96 110Q116 103 128 106V120H23Z" fill="#a81434"/>
        <path d="M23 98H128M60 127H92" stroke="#ffcdac" strokeWidth="2" strokeLinecap="round"/>
        <path d="M90 73Q95 70 100 74Q101 69 107 68M75 63Q79 61 82 64Q83 61 87 60" stroke="#b11b3d" strokeWidth="1.4"/>
      </g>
      <path d="M182 101Q182 111 193 111Q182 112 182 122Q181 112 171 111Q181 111 182 101M27 15Q27 21 34 22Q27 22 27 29Q27 22 20 22Q27 21 27 15" fill="#ffdee0"/>
    </svg>
  );
  return (
    <svg aria-hidden="true" focusable="false" className="peer-art" viewBox="0 0 202 152" fill="none">
      <g transform="rotate(9 107 79)" strokeLinejoin="round">
        <path d="M31 68L94 16Q104 8 114 16L173 68V132H31Z" fill="var(--art-shadow)"/>
        <g transform="rotate(-14 102 69)">
          <rect x="51" y="26" width="104" height="88" rx="3" fill="#efbebb" />
          <rect x="50" y="24" width="102" height="88" rx="3" fill="#fff9f0" stroke="var(--art-light)"/>
          <path d="M62 43H108M62 51H119M62 59H97M62 71H113M62 79H119" stroke="#dfa497" strokeLinecap="round" strokeWidth="2.3"/>
          <path d="M132 40C139 32 150 43 132 55C114 43 125 32 132 40" fill="var(--art-red)"/>
        </g>
        <path d="M31 68L102 107L173 68V132H31Z" fill="var(--art-light)"/>
        <path d="M31 68L102 107L31 132Z" fill="#ee8996"/>
        <path d="M173 68L102 107L173 132Z" fill="#db5369"/>
        <path d="M31 132L94 92Q103 87 111 92L173 132Z" fill="var(--art-red)" stroke="#fff0e7" strokeWidth="1.6"/>
        <circle cx="104" cy="102" r="15" fill="var(--art-shadow)"/>
        <circle cx="104" cy="102" r="12" stroke="#ffe1cd"/>
        <path d="M104 99C109 92 116 102 104 108C92 102 99 92 104 99Z" fill="#fff1e4"/>
      </g>
      <path d="M25 26Q27 40 41 41Q27 43 25 56Q24 43 11 41Q24 40 25 26M172 8Q172 17 181 17Q172 17 172 26Q172 17 164 17Q172 17 172 8" fill="var(--art-red)"/>
      <path d="M188 37V49M182 43H194M8 90H20M14 84V96" stroke="var(--art-light)" strokeWidth="2.8" strokeLinecap="round"/>
    </svg>
  );
}
