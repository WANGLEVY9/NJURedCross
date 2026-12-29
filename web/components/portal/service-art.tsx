import { KitIcon, LetterIcon, PhotosIcon, RegistrationIcon } from '@/app/(portal)/_home/home-art';
import type { ReactNode } from 'react';

function Illustration({ children }: { children: ReactNode }) {
  return (
    <svg className="home-action-art" viewBox="0 0 72 72" fill="none" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden>
      <ellipse cx="36" cy="63" rx="22" ry="2.2" fill="var(--shadow-ink)" />
      <g className="home-action-art__object">{children}</g>
    </svg>
  );
}

function Announcement() {
  return (
    <Illustration>
      <g transform="rotate(-13 36 36)">
        <path d="M18 37L21 57Q22 61 26 61H31V56L28 39Z" fill="var(--art-shadow)" />
        <path d="M8 26H29L55 13V54L29 42H8Q5 42 5 35T8 26" fill="var(--art-lining)" />
        <path d="M12 27H30L54 15V52L30 41H12Z" fill="var(--art-light)" />
        <path d="M12 29H29V40H12ZM27 35L53 26V52L27 41Z" fill="var(--art-red)" />
        <rect x="10" y="25" width="15" height="18" rx="3" fill="var(--art-shadow)"/>
        <ellipse cx="54" cy="33" rx="7" ry="22" fill="var(--art-red)" />
        <ellipse cx="55" cy="33" rx="5.2" ry="18" fill="var(--art-sheet)" />
        <path d="M55 26Q61 33 55 40Q52 33 55 26" fill="var(--art-shadow)" />
        <path d="M65 24L69 20M65 33H70M65 42L68 46" stroke="var(--art-red)" strokeWidth="2.6" />
        <path d="M13 30H20" stroke="var(--art-sheet)" strokeWidth="2"/>
      </g>
      <path d="M20 6Q21 12 27 13Q21 13 20 20Q19 13 13 13Q19 12 20 6" fill="var(--art-red)"/>
    </Illustration>
  );
}

function ReturnBox() {
  return (
    <Illustration>
      <path d="M10 32L32 23L60 31V52L37 62L10 53Z" fill="var(--art-shadow)" />
      <path d="M10 32L37 42V62L10 53Z" fill="var(--art-red)" />
      <path d="M10 32L37 42L29 49L3 39Z" fill="var(--art-light)" />
      <path d="M60 31L37 42L46 49L68 38Z" fill="var(--art-lining)" />
      <path d="M10 32L32 22L26 16L4 25ZM32 22L60 31L66 24L40 15Z" fill="var(--art-light)" />
      <path d="M54 28Q51 9 30 20L35 25L17 25L19 7L25 13Q50 -4 54 28Z" fill="var(--art-red)" stroke="var(--art-sheet)" strokeWidth="1.4" />
      <path d="M24 14Q42 2 52 20Q47 14 32 20Z" fill="var(--art-shadow)"/>
      <path d="M17 51L29 56" stroke="var(--art-sheet)" strokeWidth="1.8" />
    </Illustration>
  );
}

function Receipt() {
  return (
    <Illustration>
      <g transform="rotate(9 35 36)">
        <rect x="14" y="12" width="44" height="48" rx="3" fill="var(--art-shadow)" />
        <path d="M10 8H53V55L49 51L44 55L39 51L34 55L29 51L24 55L19 51L15 55L10 51Z" fill="var(--art-sheet)" stroke="var(--art-light)" strokeWidth="1.8"/>
        <path d="M17 17H38M17 22H43" stroke="var(--art-red)" strokeWidth="2.2"/>
        <path d="M17 30H45M17 35H32M17 40H26" stroke="var(--art-light)" strokeWidth="2.4"/>
      </g>
      <circle cx="50" cy="45" r="14" fill="var(--art-red)" stroke="var(--art-sheet)" strokeWidth="2"/>
      <path d="M44 38L50 45L56 38M44 45H56M45 49H55M50 45V54" stroke="var(--art-sheet)" strokeWidth="2"/>
    </Illustration>
  );
}

function Hall() {
  return (
    <Illustration>
      <path d="M6 25L36 7L66 25Z" fill="var(--art-red)" />
      <path d="M11 26H61V31H11Z" fill="var(--art-shadow)" />
      <path d="M16 32H56V54H16Z" fill="var(--art-lining)"/>
      <path d="M17 32V53M55 32V53M26 32V53M46 32V53" stroke="var(--art-light)" strokeWidth="5"/>
      <path d="M31 54V41A5 5 0 0 1 41 41V54Z" fill="var(--art-red)"/>
      <circle cx="36" cy="18" r="3" fill="var(--art-sheet)"/>
      <path d="M10 54H62V57H10ZM6 58H66V61H6Z" fill="var(--art-shadow)"/>
    </Illustration>
  );
}

export const graphics = {
  '/submit': LetterIcon, '/photos': PhotosIcon, '/tasks': RegistrationIcon, '/showcase': Announcement,
  '/materials/borrow': KitIcon, '/materials/return': ReturnBox, '/materials/reimburse': Receipt, '/materials/rooms': Hall,
};
