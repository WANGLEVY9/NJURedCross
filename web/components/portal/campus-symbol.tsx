export type CampusSymbol = 'events' | 'status' | 'borrow' | 'games' | 'submit' | 'photos' | 'tasks' | 'showcase' | 'returns' | 'budget' | 'rooms' | 'welcome';

export function SignArt({ name }: { name: CampusSymbol }) {
  return (
    <svg className="campus-symbol" focusable="false" viewBox="0 0 100 96" fill="none" stroke="#202d47" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      {name === 'events' && <g transform="rotate(-9 50 50)">
        <rect x="14" y="22" width="75" height="63" rx="10" fill="#fa9f55"/>
        <rect x="10" y="15" width="75" height="63" rx="10" fill="#fffcec"/>
        <path d="M10 36V25q0-10 10-10h55q10 0 10 10v11Z" fill="#ffcd4b"/>
        <path d="M28 7v16M67 7v16" strokeWidth="7"/>
        <path d="m27 53 14 12 25-22" stroke="#e7314a" strokeWidth="8"/>
      </g>}
      {name === 'status' && <g transform="rotate(8 50 50)">
        <rect x="11" y="13" width="58" height="68" rx="7" fill="#76c8f6"/>
        <rect x="16" y="9" width="58" height="66" rx="7" fill="#fffef1"/>
        <path d="M27 26h30M27 39h20M27 52h10"/>
        <path d="m74 69 14 15" strokeWidth="13"/><path d="m74 69 14 15" strokeWidth="6" stroke="#ee6b47"/>
        <circle cx="60" cy="57" r="21" fill="#9ce2fc"/><path d="M48 54q2-8 11-9" stroke="white" strokeWidth="5"/>
      </g>}
      {name === 'borrow' && <g transform="rotate(6 50 50)">
        <path d="M37 32V17q0-6 7-6h12q7 0 7 6v15" strokeWidth="11"/><path d="M37 32V17q0-6 7-6h12q7 0 7 6v15" stroke="#ffebaf" strokeWidth="4"/>
        <rect x="10" y="28" width="82" height="54" rx="12" fill="#b32034"/>
        <rect x="7" y="24" width="80" height="53" rx="12" fill="#ff6351"/>
        <path d="M9 44h77M23 35v16m47-16v16"/><path fill="#fff7d9" d="M46 68 31 53C21 40 37 31 46 43 54 31 71 39 61 53Z"/>
      </g>}
      {name === 'games' && <g transform="rotate(-10 50 50)">
        <path d="M12 31 53 9l36 19v39L50 89 12 70Z" fill="#fffced"/>
        <path d="m12 31 38 20 39-23v39L50 89V51L12 31Z" fill="#9e91fc"/>
        <path d="M12 31v39l38 19V51Z" fill="#ffc0a9"/>
        <ellipse cx="50" cy="29" rx="8" ry="5.5" fill="#e83352" stroke="none"/>
        {[[23,49],[39,71],[61,55],[70,61],[78,67]].map(([x,y])=><circle key={x} cx={x} cy={y} r="4.7" fill="#202d47" stroke="none"/>)}
      </g>}
      {name === 'submit' && <g transform="rotate(-8 49 49)">
        <rect x="11" y="28" width="77" height="54" rx="9" fill="#ff866f"/>
        <path d="M15 31 45 10q5-4 10 0l29 21" fill="#ffba92"/>
        <path d="M23 51V20Q23 15 29 15H70Q76 15 76 20V51L49 66Z" fill="#fffdee"/>
        <path d="M34 28H62M34 38H53" strokeWidth="3.5"/>
        <path d="m13 35 36 25 38-25M14 77l26-22m46 22L59 55" />
        <path d="M50 72 38 60C32 51 43 44 50 52 57 44 69 51 62 60Z" fill="#ee3f54" strokeWidth="3.5"/>
      </g>}
      {name === 'photos' && <g transform="rotate(8 50 50)">
        <path fill="#a789fa" d="m27 28 7-13h30l8 13"/>
        <rect x="7" y="26" width="86" height="56" rx="10" fill="#c5b1ff"/>
        <path d="M8 40H92V62H8" fill="#9d85ee" />
        <path d="M17 18H25" strokeWidth="7" />
        <circle cx="47" cy="54" r="22" fill="#fffded"/>
        <circle cx="47" cy="54" r="14" fill="#81dffd"/>
        <path d="m42 52 4-4M76 34h7" stroke="#fffde9" strokeWidth="5" />
        <path d="M75 6v12m-6-6h12" stroke="#ed3a51" strokeWidth="4"/>
      </g>}
      {name === 'tasks' && <g transform="rotate(-7 47 46)">
        <rect x="15" y="12" width="62" height="74" rx="8" fill="#67dec6"/>
        <rect x="22" y="20" width="48" height="57" rx="4" fill="#fffdf0" strokeWidth="3.2" />
        <rect x="32" y="7" width="28" height="17" rx="6" fill="#ffc955"/>
        <path d="M32 37h26m-26 11h16m-16 11h9"/>
        <circle cx="70" cy="68" r="20" fill="#ff795f"/><path d="m61 68 6 6 12-13" stroke="white" strokeWidth="5"/>
      </g>}
      {name === 'showcase' && <g transform="rotate(-13 47 47)">
        <path d="m20 53 4 25q1 6 11 5l7-2-5-27Z" fill="#56d7c2"/>
        <path d="M17 28h19l34-14v58L35 58H17Q7 58 7 43t10-15Z" fill="#ffcc53"/>
        <path d="M33 29v29H17Q7 58 7 43t10-15Z" fill="#ff7765"/>
        <ellipse cx="70" cy="43" rx="11" ry="30" fill="#fffde8"/>
        <path d="M64 35q12 9 0 16M88 31l4-5m-3 17h6m-7 12 4 5" />
        <path d="M44 36 52 33" stroke="white" strokeWidth="5"/>
      </g>}
      {name === 'returns' && <g transform="rotate(6 50 50)">
        <path d="m15 40 32-14 35 12v33L50 87 15 73Z" fill="#ffbd62"/>
        <path d="M50 55v32l32-16V38Z" fill="#fa925a"/>
        <path d="m15 40 35 15 32-17-35-12Z" fill="#945e54"/>
        <path d="m15 40 35 15-10 13L5 52Zm35 15 32-17 11 11-33 19Z" fill="#ffdc85"/>
        <path d="M62 37Q61 19 40 22l4 9-23-9L32 4l3 7q36-9 39 22Z" fill="#68dfc2" strokeWidth="3.6" />
      </g>}
      {name === 'budget' && <g transform="rotate(9 50 47)">
        <path d="M13 14Q13 8 20 8H70V75L60 69 49 77 39 69 27 77 13 71Z" fill="#fffbeb"/>
        <path d="M24 22h32M24 34h24m-24 12h14m-14 11h16"/>
        <circle cx="67" cy="62" r="23" fill="#ffca49"/>
        <path d="M58 49 67 60l9-11M58 60h18m-18 8h18m-9-8v16" strokeWidth="4.5"/>
      </g>}
      {name === 'rooms' && <g transform="rotate(-5 50 49)">
        <path d="M15 32h70v45H15Z" fill="#ffbb93"/>
        <path d="M8 32Q27 31 50 10 74 31 92 32l-7 8H16Z" fill="#82d9cf"/>
        <path d="M10 77h79v8H10Z" fill="#fff8de"/>
        <path d="M38 77V64a12 12 0 0 1 24 0v13M26 50v14m48-14v14" fill="#fffbeb"/>
      </g>}
      {name === 'welcome' && <g transform="rotate(-9 50 50)">
        <path d="M50 82C22 63 9 52 9 34c0-22 29-31 41-10C62 3 91 12 91 34c0 18-13 29-41 48Z" fill="#fb5c61" />
        <path d="M21 31q1-6 9-6M22 48h16l7-12 8 23 6-14h18" stroke="#fffaec" strokeWidth="5"/>
      </g>}
    </svg>
  );
}
