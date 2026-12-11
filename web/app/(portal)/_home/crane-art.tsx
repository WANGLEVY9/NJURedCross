'use client';

import { useRef, useState } from 'react';

export interface CraneMessage {
  id?: string;
  content?: string;
  author?: string;
}

/** Folded facets, not an icon font — geometry copied verbatim from home-cranes.js:9-15. */
export function CraneArt() {
  return (
    <svg viewBox="0 0 160 120" aria-hidden="true">
      <polygon className="crane__wing-back" points="77,72 49,8 57,78 82,98" />
      <polygon className="crane__wing" points="80,88 9,33 58,99 83,108" />
      <polygon className="crane__wing-light" points="80,88 142,15 106,96 83,108" />
      <polygon className="crane__body" points="58,99 80,66 106,96 83,108" />
      <polygon className="crane__neck" points="96,93 127,64 145,65 132,70 107,100 83,108" />
      <path className="crane__fold" d="M80 66 83 108 58 99M83 108 142 15M9 33 80 88" />
    </svg>
  );
}

export function Crane({ index, message }: { index: number; message: CraneMessage }) {
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const noteId = `crane-note-${index}`;

  return (
    <div
      ref={wrapperRef}
      className={`home-crane home-crane--${index}${open ? ' is-open' : ''}`}
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => {
        // Leaving with the pointer must not collapse a note the keyboard still holds.
        if (!wrapperRef.current?.contains(document.activeElement) && !open) setExpanded(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="home-crane__trigger"
        aria-label={`展开${message.author || '志愿者'}的寄语`}
        aria-expanded={expanded}
        aria-controls={noteId}
        aria-describedby={noteId}
        onClick={() => {
          setExpanded(true);
          setOpen(true);
        }}
        onFocus={() => setExpanded(true)}
        onBlur={() => {
          setOpen(false);
          setExpanded(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          setOpen(false);
          setExpanded(false);
          triggerRef.current?.blur();
        }}
      >
        <CraneArt />
      </button>
      <span id={noteId} className="home-crane__note">
        <span>{message.content}</span>
        <small>{`—— ${message.author || '一位南大志愿者'}`}</small>
      </span>
    </div>
  );
}