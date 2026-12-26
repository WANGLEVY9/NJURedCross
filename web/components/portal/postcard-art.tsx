import { useId } from 'react';
import { CalendarDays, Camera, Gift, HeartHandshake, PackageOpen } from 'lucide-react';
import { InkStroke, PaperFlight } from '@/app/(portal)/_home/home-art';

export type Edition = 'events' | 'outreach' | 'community' | 'materials' | 'member';
const art = {
  events: { label: 'ACTIVITIES', Icon: CalendarDays, word: '善意', name: '活动广场' },
  outreach: { label: 'STORIES', Icon: Camera, word: '热心', name: '宣传广场' },
  community: { label: 'TOGETHER', Icon: Gift, word: '温暖', name: '内建广场' },
  materials: { label: 'SUPPLIES', Icon: PackageOpen, word: '物资', name: '物资广场' },
  member: { label: 'VOLUNTEER', Icon: HeartHandshake, word: '志愿', name: '会员中心' },
};

/** Each impression carries its own label. These decorative stamps are not official seals. */
export function EditionMark({ edition }: { edition: Edition }) {
  const id = useId().replace(/[^a-z0-9_-]/gi, '');
  const { Icon, label } = art[edition];
  return (
    <svg className="folio-stamp" viewBox="0 0 167 124" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <path id={id + '-north'} d="M64 61a40 40 0 0 1 80 0" />
        <path id={id + '-south'} d="M57 62a47 47 0 0 0 94 0" />
      </defs>
      <g stroke="currentColor">
        <circle cx="104" cy="61" r="58.8" fill="var(--stamp-bg, var(--journal-paper))" stroke="none" />
        <circle cx="104" cy="61" r="55" strokeWidth="1.9" />
        <circle cx="104" cy="61" r="51.8" strokeWidth=".8" />
        <circle cx="104" cy="61" r="35.2" strokeWidth="1.6" />
        {[45,51,57,63,69].map(y => <path key={y} d={'M1 '+y+'q14 8 28 1t27 1'} strokeWidth="1.6" />)}
      </g>
      <Icon x="82" y="38" width="44" height="44" strokeWidth="1.58" />
      <g fill="currentColor" textAnchor="middle" fontFamily="Georgia,serif" fontWeight="bold">
        <text fontSize="11.8" letterSpacing="2.5"><textPath href={'#'+id+'-north'} startOffset="50%">NJU RED CROSS</textPath></text>
        <text fontSize="11" letterSpacing="2.5"><textPath href={'#'+id+'-south'} startOffset="50%">{label}</textPath></text>
        <circle cx="146" cy="67" r="2.3"/><circle cx="62" cy="67" r="2.3"/>
      </g>
    </svg>
  );
}

export function LetterTitle({ text, edition }: { text: string; edition: Edition }) {
  const { word } = art[edition];
  const parts = edition === 'community' && !text.includes('，') && text.startsWith('把温暖')
    ? [text.slice(0, 3), text.slice(3)]
    : text.split('，');
  const first = parts[0] ?? '';
  const index = first.indexOf(word);
  return (
    <>
      <span>{index < 0 ? first : <>{first.slice(0, index)}<em>{word}<InkStroke /></em>{first.slice(index + word.length)}</>}{text.includes('，') && '，'}</span>
      {parts.length > 1 && <span>{parts.slice(1).join('，')}</span>}
    </>
  );
}

/** Folded aeroplane, heart, and sailboat share the home crane's flight path. */
export function FoldedNote({ edition }: { edition: Edition }) {
  if (edition === 'events') return <PaperFlight />;
  return (
    <svg className="home-flight" viewBox="0 0 304 144" fill="none" aria-hidden="true" focusable="false">
      <path d="M2 131C50 122 96 111 113 79C132 45 92 37 82 64C70 101 144 120 195 66" stroke="currentColor" strokeWidth="1.6" strokeDasharray="6 6" strokeLinecap="round" />
      <g className="home-flight__bird" stroke="var(--text-on-accent)" strokeWidth=".63" strokeOpacity=".35" strokeLinejoin="round">
        {edition === 'outreach' ? (
          <g transform="translate(166 4)">
            <path d="M4 34L132 0L47 52Z" fill="var(--brand-crimson)" />
            <path d="M47 52L132 0L54 86Z" fill="var(--action-primary-hover)" />
            <path d="M54 86L67 60L132 0Z" fill="var(--action-primary)" />
            <path d="M56 56L132 0L94 75Z" fill="var(--brand-crimson)"/>
            <path d="M56 56L93 74L124 9Z" fill="var(--action-primary)" />
            <path d="M47 52L4 34L128 2Z" fill="var(--bird-face)" />
          </g>
        ) : edition === 'materials' ? (
          <g transform="translate(165 -1) rotate(-13 70 60)">
            <path d="M7 44L67 26L132 44L66 80Z" fill="var(--action-primary-hover)"/>
            <path d="M28 56L68 1L103 55Z" fill="var(--brand-crimson)"/>
            <path d="M68 1L53 58L103 55Z" fill="var(--bird-face)"/>
            <path d="M7 44L33 80H104L132 44L68 53Z" fill="var(--action-primary)"/>
            <path d="M7 44L65 56L104 80H33Z" fill="var(--brand-crimson)"/>
            <path d="M33 80L65 56L104 80Z" fill="var(--action-primary-hover)"/>
          </g>
        ) : (
          <g transform="translate(182 3) rotate(12 53 52)">
            <path d="M5 21L24 3H40L53 16L66 3H82L101 21V46L53 91L5 46Z" fill="var(--brand-crimson)"/>
            <path d="M5 21L24 3H40L53 16L5 46Z" fill="var(--bird-face)"/>
            <path d="M53 16L66 3L101 21L82 3H66Z" fill="var(--action-primary)"/>
            <path d="M53 16L81 3L101 21V46Z" fill="var(--brand-crimson)"/>
            <path d="M53 16L101 46L53 91Z" fill="var(--action-primary)"/>
            <path d="M5 46L53 48V91Z" fill="var(--action-primary-hover)"/>
            <path d="M53 48L101 46L53 91Z" fill="var(--brand-crimson)"/>
          </g>
        )}
      </g>
    </svg>
  );
}
