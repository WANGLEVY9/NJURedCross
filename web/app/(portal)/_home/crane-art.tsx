'use client';

import { Mail } from 'lucide-react';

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

type CraneProps = {
  index: number;
  message: CraneMessage;
  active: boolean;
  onPreview: () => void;
  onDismiss: () => void;
};

/** The note has a fixed reading area so fingers never cover the message.
 * Keep a keyboard selection when the hover pointer moves away. */
export function Crane({ index, message, active, onPreview, onDismiss }: CraneProps) {
  const noteId = `crane-note-${index}`;
  return (
    <div className={`home-crane home-crane--${index}${active ? ' is-open' : ''}`}>
      <button
        type="button"
        className="home-crane__trigger"
        aria-label={`展开${message.author || '志愿者'}的寄语`}
        aria-expanded={active}
        aria-controls={noteId}
        aria-describedby={noteId}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') onPreview(); }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse' && document.activeElement !== e.currentTarget) onDismiss();
        }}
        onClick={onPreview}
        onFocus={onPreview}
        onBlur={onDismiss}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            onDismiss();
            return;
          }
          if (active && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            const note = document.getElementById(noteId);
            if (note && note.scrollHeight > note.clientHeight) {
              event.preventDefault();
              note.scrollBy({ top: event.key === 'ArrowUp' ? -48 : 48 });
            }
          }
        }}
      >
        <CraneArt />
        <span aria-hidden="true" className="home-crane__mail"><Mail /></span>
      </button>
    </div>
  );
}