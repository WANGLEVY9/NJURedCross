import { useId } from 'react';
import { GateInscriptions } from './gate-inscriptions';

/**
 * North Building, south elevation. One drawing for the day scene and the ink
 * imprint on the paper pages. Geometry is centred at x=0, with the lawn at 340.
 * Reference for proportions only: https://dawww.nju.edu.cn/info/1201/10711.htm
 */
export function NorthBuilding({ ink = false }: { ink?: boolean }) {
  const id = useId();
  const paint = (color: string) => ink ? 'none' : color;
  const line = (color: string) => ink ? 'currentColor' : color;
  const edge = line('#324d63');
  const roof = paint('#506987');
  const stone = paint('#f6e3c2');
  const windowId = 'nju-casement-' + id;
  const wingId = 'nju-wing-' + id;

  return (
    <g data-landmark="north-building" strokeLinejoin="round" strokeLinecap="round" fill="none"
      stroke={ink ? 'currentColor' : 'none'} strokeWidth={ink ? 1.85 : 0}>
      <defs>
        <g id={windowId}>
          <path d="M-7 0H7V27H-7Z" fill={paint('#335776')} stroke={line('#87483d')} strokeWidth={ink ? 2 : 3.6} />
          <path d="M-5 2H5V9H-5Z" fill={paint('#9dd3e1')} stroke="none" />
          <path d="M0 0V26M-7 10H7M-7 15H7" stroke={line('#edc59b')} strokeWidth={ink ? 1.3 : 1.6} />
          <path d="M-9 28H9" stroke={line('#fbe6c6')} strokeWidth={ink ? 2 : 3} />
        </g>
        <g id={wingId}>
          <path d="M42 227H338V335H42Z" fill={paint('#99a7b2')} />
          <path d="M49 233H338V245H49Z" fill={ink ? 'currentColor' : '#6b7c8b'} opacity={ink ? .24 : 1} />
          <path d="M43 276H338M43 317H338" stroke={line('#cbd2ce')} strokeWidth={ink ? 2 : 5} />
          <path d="M48 334H342V326H338V321H48Z" fill={paint('#768897')} />
          {Array.from({ length: 11 }, (_, i) => (
            <g key={i} transform={'translate(' + (68 + i * 25.2) + ' 0)'}>
              <use href={'#' + windowId} y="245" />
              <use href={'#' + windowId} y="285" />
            </g>
          ))}
          <path d="M48 151H294V185Q323 214 365 217Q356 232 335 235H48Z" fill={roof} stroke={edge} strokeWidth={ink ? 2 : 3.5} />
          <path d="M48 154H293V184Q320 215 365 217M292 155q14-6 5-15q-6 9-14 5l5 9"
            stroke={edge} strokeWidth={ink ? 3 : 6} />
          <path d="M48 160H289" stroke={line('#97acbc')} strokeWidth={ink ? 1.5 : 3.5} />
          {Array.from({ length: 24 }, (_, i) => (
            <path key={i} d={'M' + (59 + i * 9.7) + ' 163 q0 32 ' + Math.round(6 + Math.pow(i / 23, 4) * 51) + ' 60'}
              stroke={line('#8198ad')} strokeWidth={ink ? 1.45 : 2.4} />
          ))}
          <path d="M49 225H322Q350 225 364 217M48 232H334" stroke={edge} strokeWidth={ink ? 2.2 : 4} />
          <path d="M51 239H330" stroke={line('#ac6045')} strokeWidth={ink ? 1.5 : 4} />
        </g>
      </defs>
      <use href={'#' + wingId} /><use href={'#' + wingId} transform="scale(-1 1)" />

      {/* Five-storey masonry tower with a narrow centre bay and two deep reveals. */}
      <path d="M-54 69H54V334H-54Z" fill={paint('#9baab4')} stroke={line('#536979')} strokeWidth={ink ? 2.3 : 3} />
      <path d="M-29 72H29V330H-29Z" fill={paint('#83929f')} />
      <path d="M-54 71H54V86H-54Z" fill={ink ? 'currentColor' : '#40536b'} opacity={ink ? .18 : .86} />
      <g stroke={line('#647b89')} strokeWidth={ink ? 1.35 : 3} opacity={ink ? .75 : .55}>
        <path d="M-53 101h13m-11 8h5m-2 37h17m-4 8h6m-25 20h12m-6 9h9m-10 34h8m-12 7h19m-12 18h8m-3 25h5m-16 19h8" />
        <path d="M34 104h11m-1 7h8m-13 25h7m-13 10h9m2 19h10m-17 36h11m-5 8h8m-20 28h12m-3 7h6m-4 44h9m-12 13h11" />
        <path d="M-23 161h11m-5 8h5m14 44h15m-10 8h6" />
      </g>
      {[-19, 0, 19].map(x => <use key={x} href={'#' + windowId} x={x} y="84" />)}
      <path d="M-31 100H31V115H-31Z" fill={paint('#e2c5a1')} />
      <path d="M-31 102H31M-34 115H34M-27 119H27" stroke={line('#fff0cd')} strokeWidth={ink ? 2.3 : 4} />
      <path d="M-29 102V115M-19 102V115M-10 102V115M0 102V115M10 102V115M19 102V115M29 102V115"
        stroke={line('#fff1d5')} strokeWidth={ink ? 2.1 : 4} />
      {[129, 184].map(y => (
        <g key={y} transform={'translate(0 ' + y + ')'}>
          <path d="M-11-2H11M-10 29H10" stroke={line('#f2dabb')} strokeWidth={ink ? 2 : 4} />
          <use href={'#' + windowId} />
        </g>
      ))}
      <path d="M-30 235H30V275H-30Z" fill={stone} />
      {[-18, 0, 18].map(x => <use key={x} href={'#' + windowId} x={x} y="240" />)}
      <path d="M-30 272H30V331H-30Z" fill={paint('#364f66')} />
      <path d="M-14 283H14V330H-14Z" fill={paint('#bd483d')} />
      <path d="M-11 287H-2V306H-11ZM2 287H11V306H2Z" fill={paint('#f7cc81')} />
      <path d="M0 283V329M-11 314H-2V325H-11ZM2 314H11V325H2Z" stroke={line('#813134')} strokeWidth="2.5" />
      <path d="M-33 276H-25V330H-33ZM25 276H33V330H25ZM-35 267H35V274H-35Z" fill={stone} />
      <path d="M-34 273H34M-30 279H30" stroke={edge} strokeWidth="3" />
      <path d="M-57 339H57V332H39V327H-39V332H-57Z" fill={stone} />
      <path d="M-39 333H39" stroke={line('#a79990')} strokeWidth="2" />

      {/* Cross ridge, curled ridge ends, red star on the triangular gable. */}
      <path d="M-42 50L-36 18H36L42 50Z" fill={roof} stroke={edge} strokeWidth="3" />
      <path d="M-35 24H35M-31 30H31" stroke={line('#93a8b9')} strokeWidth="2" />
      <path d="M-39 44L-36 18Q-26 19-28 11M39 44L36 18Q26 19 28 11" stroke={edge} strokeWidth={ink ? 3 : 5.5} />
      <path d="M-67 61Q-29 48 0 20Q29 48 67 61L55 73H-55Z" fill={roof} stroke={edge} strokeWidth="3" />
      <path d="M-40 54L0 20L40 54Z" fill={paint('#ffc884')} stroke={edge} strokeWidth={ink ? 2.4 : 5} />
      <path d="M-31 51L0 26L31 51" stroke={line('#b57447')} strokeWidth="2.2" />
      <path d="M0 20V12M-2.4 9Q-8 1 0 1Q8 1 2.4 9Z" stroke={edge} strokeWidth="3.5" fill={edge} />
      <path d="M-68 58Q-34 53-32 53H32Q48 55 68 58L60 68H-60Z" fill={roof} stroke={edge} strokeWidth="2.4" />
      {Array.from({ length: 17 }, (_, i) => (
        <path key={i} d={'M'+(i-8)*6+' 56l'+(i-8)*.95+' 10'} stroke={line('#a8bdc9')} strokeWidth={ink ? 1.2 : 2.5} />
      ))}
      <path d="M-67 58q2 10 24 10H43Q65 68 67 58M-57 74H57" stroke={edge} strokeWidth={ink ? 2.6 : 5} />
      <path d="M-52 79H52" stroke={line('#aa553d')} strokeWidth={ink ? 1.7 : 4} />
      <path transform="translate(0 38) scale(1.1) translate(0 -38)" d="M0 22L4.3 34H17L6.8 41.3L10.8 54L0 46.3L-10.8 54L-6.8 41.3L-17 34H-4.3Z"
        fill={line('#f3313b')} stroke={line('#bd242f')} strokeWidth={ink ? 1.7 : 2.2} />
      {!ink && <path d="M0 23V40L-16 35H-4Z" fill="#ff6756" />}

      {/* Climbing ivy leaves space for all three upper windows and the entrance. */}
      {ink ? (
        <path opacity=".8" d="M-52 259q17-11 8-27 17-6 10-16 9-2 5-18 13 0 8-10 7-1 10-21M-48 234l-4-20m15 10 14-6m-6-14-5-15M50 192q-8-5-4-17-14-3-12-13-11-9-6-16-10-6-7-16M44 175l6-18m-16 4-12-1" />
      ) : (
        <>
          <path fill="#397f60" d="M-55 307V125q7 4 9 14 14-7 11 11 15-3 11 13 14-6 16 5 0 11-9 11 3 14-11 12 8 18-4 23 9 5-1 19 8 13-6 15 13 8 1 24 0 20-17 35" />
          <path fill="#54a765" d="M-56 267V156q9-9 12 6 9-5 12 6 6 13-5 19 6 12-6 18 10 11 0 19 10 12-3 19 2 14-10 24" />
          <path fill="#417f60" d="M55 87V248q-10-4-9-20-15-3-5-20-12-10-2-20-17-4-6-16-15 2-12-13-15-2-7-13-3-9 9-11 11 1 13-17-2-18 10-13-3-11 9-18" />
          <path fill="#60ae66" d="M55 116V198q-14 0-7-17-12-3-5-13-14-1-12-11-12-3-6-12 4-7 13-3-3-12 7-10-2-10 10-16" />
          <path d="M-51 176l9 4m-6 43 6-6m22-52 5 4m53-14 6-7m5 38-4-6M-50 239l4 3" stroke="#a4d36e" strokeWidth="4" />
        </>
      )}
    </g>
  );
}

/**
 * Gulou campus, Hankou Road. The main lintel, lower pedestrian gates, stepped
 * plinth and flagpole are proportioned from the university's frontal photograph.
 * https://www.nju.edu.cn/info/1056/429851.htm
 */
export function GulouGate() {
  const star = 'M0-10 2.245-3.09 9.51-3.09 3.633 1.18 5.878 8.09 0 3.82-5.878 8.09-3.633 1.18-9.51-3.09-2.245-3.09Z';
  return (
    <g data-landmark="gulou-gate" strokeLinejoin="round" strokeLinecap="round">
      {/* A sunlit, tree-lined avenue is visible through all three openings. */}
      <path fill="#bde6e4" d="M-165 56H-87V27H87V56H165V138H-165Z" />
      <path fill="#8bcf7b" d="M-168 130V63Q-103 30-61 75Q-28 59 1 90Q25 64 63 77Q77 36 168 50V130Z" />
      <path fill="#93d568" d="M-177 109H177V144H-177Z" />
      <ellipse cy="139" rx="233" ry="11" fill="#9ad967" />
      <path fill="#ffdfa6" d="M-5 105H5C17 120 40 129 62 142C95 171 13 193-334 209Q-142 187-83 161Q-32 142-5 105" />
      <path fill="#f4c58d" d="M-5 105H5L19 117H-16Z" />
      {[-1, 1].map(side => (
        <g key={side} transform={'scale(' + side + ' 1)'}>
          {[0, 1, 2, 3].map(i => (
            <g key={i} transform={'translate(' + [15, 31, 58, 130][i] + ' ' + [106, 112, 124, 138][i] + ') scale(' + [.25, .42, .68, .73][i] + ')'}>
              <path d="M0 0V-73M0-21L-16-43M0-43L19-65" stroke="#33565b" strokeWidth="6" fill="none" />
              <path d="M-20-50Q-51-55-40-77Q-54-92-33-101Q-25-124 0-117Q21-126 33-103Q52-100 45-72Q38-51 18-55Q4-33-20-50"
                fill={['#64b575','#46aa75','#298769','#328568'][i]} />
              <path d="M-39-76Q-55-93-32-102Q-21-124 1-117Q17-124 28-106Q20-87 2-96Q-13-74-39-76"
                fill={['#aeda77','#80c771','#50b875','#3fa978'][i]} />
            </g>
          ))}
          {/* Lower side bay, broad end post and recessed soffit. */}
          <path d="M96 51H191V139H137V67H96Z" fill="#a7acba" />
          <path d="M95 45H192V138H143V61H95Z" fill="#e8e7de" stroke="#758295" strokeWidth="2" />
          <path d="M145 62H191V137H145Z" fill="#d7e0e5" />
          <path d="M145 77H191M145 94H191M145 111H191" stroke="#b5c1ca" strokeWidth="1.8" />
          <path d="M94 42H202V51H94Z" fill="#fffdf3" stroke="#7b8997" strokeWidth="2" />
          <path d="M96 52H194L191 57H96Z" fill="#aab5bf" />
          <path d="M70 39L62 49V137H72Z" fill="#83909e" />
        </g>
      ))}
      <path d="M-176 84H-159V93H-176Z" fill="#405785" />
      <path d="M-171 88H-164" stroke="#b4cae1" strokeWidth="2" />
      <path d="M-71 37H71L62 50H-62Z" fill="#788797" />
      <path d="M-100 12H100V138H69V42H-69V138H-100Z" fill="#fffaed" stroke="#828b96" strokeWidth="2.4" />
      <path d="M-98 17H98V22.4H-98Z" fill="#d8dbdb" />
      <path d="M-120 5H120L103 21H-103Z" fill="#b2bec8" />
      <path d="M-122 0H122V10H-122Z" fill="#fffcf2" stroke="#758399" strokeWidth="2.4" />
      <path d="M-122 2H122" stroke="#fffef5" strokeWidth="3" />
      <path d="M-104 20H104" stroke="#7b8390" strokeWidth="2.6" />
      {[-85, 85].map(x => (
        <g key={x} transform={'translate(' + x + ' 0)'}>
          <path d="M-15 43H15M-15 65H15M-15 87H15" stroke="#dfdfda" strokeWidth="1.5" />
          <path d="M-17 109H17V140H-17Z" fill="#dbe1e6" stroke="#8c98a4" strokeWidth="1.8" />
          <path d="M-17 108H17V114H-17Z" fill="#fffcf2" />
        </g>
      ))}
      <GateInscriptions />

      {/* The flagpole stands on the small stepped block above the central bay. */}
      <g data-gate-flag="">
        <path d="M0-108V-9" stroke="#647587" strokeWidth="5" />
        <path d="M1-104V-11" stroke="#fefce7" strokeWidth="2" />
        <circle cy="-108" r="3.8" fill="#556575" />
        <path d="M-35 0V-8H-11V-15H11V-8H35V0Z" fill="#fbf9ef" stroke="#7b8791" strokeWidth="2" />
        <path d="M-10-8H10" stroke="#b2bcc4" strokeWidth="2" />
        <path d="M2-103C31-119 47-88 80-102L79-51C51-36 31-67 2-52Z" fill="#ea283c" />
        <path d="M2-103C31-119 47-88 80-102L80-94C47-80 31-111 2-95Z" fill="#fa414a" />
        <path d="M2-60C35-74 48-42 79-58V-51C51-36 31-67 2-52Z" fill="#c91c38" />
        <g fill="#ffe05b">
          <path d={star} transform="translate(15 -93) scale(.84)" />
          <path d={star} transform="translate(28 -102) rotate(20) scale(.29)" />
          <path d={star} transform="translate(33 -96) rotate(8) scale(.29)" />
          <path d={star} transform="translate(33 -89) rotate(-16) scale(.29)" />
          <path d={star} transform="translate(28 -84) rotate(-36) scale(.29)" />
        </g>
      </g>

      {/* Stone spheres, flowerbeds, and their short shadows on the approach. */}
      {[-1, 1].map(side => (
        <g key={side} transform={'scale(' + side + ' 1)'}>
          {[0, 1, 2].map(i => (
            <g key={i} transform={'translate(' + (66 + i * 15) + ' ' + (135 + i * 6) + ') scale(' + (.77 + i * .18) + ')'}>
              <ellipse cx="2" cy="6" rx="9" ry="3" fill="#708959" opacity=".46" />
              <circle r="6.5" fill="#a8b2bc" />
              <circle cx="-1" cy="-2" r="5.1" fill="#fff5dd" />
            </g>
          ))}
          <path d="M151 146Q141 129 157 122Q155 103 177 104Q193 80 207 103Q242 98 239 128Q255 136 248 146Z" fill="#388965" />
          <path d="M154 126Q153 102 174 107Q190 82 209 103Q202 124 183 117Q173 131 154 126" fill="#68b873" />
          <path d="M116 129H153L149 145H120Z" fill="#c96e52" />
          <path d="M114 129H154" stroke="#f7ac79" strokeWidth="5" />
          <path d="M120 124Q113 111 129 115Q135 103 143 115Q155 112 149 125Z" fill="#47875a" />
          <circle cx="121" cy="120" r="5" fill="#ff7477" /><circle cx="134" cy="117" r="5" fill="#ffcb70" /><circle cx="147" cy="121" r="5" fill="#f6757e" />
        </g>
      ))}
    </g>
  );
}
