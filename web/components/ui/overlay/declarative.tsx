'use client';

/**
 * Declarative overlays for page authors who prefer JSX. They bridge into the
 * same store as the imperative API, so there is exactly one close-guard
 * pipeline, one stack and one exit choreography.
 *
 * A refused close (guard returned false) leaves the overlay open by design;
 * `onOpenChange` is the source of truth for the parent's `open` state.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { detachOverlay, mountOverlay, setDrawerLayout, type CloseGuard, type OverlayController, type OverlayKind, type OverlayTone } from './store';

export interface OverlayProps {
  open: boolean;
  title: string;
  eyebrow?: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  dismissible?: boolean;
  tone?: OverlayTone;
  workspace?: boolean;
  className?: string;
  beforeClose?: CloseGuard | null;
  onOpenChange?: (open: boolean) => void;
  /** Receives the controller so callers can install protectDrawerDraft. */
  onController?: (controller: OverlayController | null) => void;
}

function useOverlayBridge(kind: OverlayKind, props: OverlayProps) {
  const controllerRef = useRef<OverlayController | null>(null);
  const latest = useRef(props);
  const visibleGuard = useRef(props.beforeClose);
  useEffect(() => {
    latest.current = props;
    if (props.open) visibleGuard.current = props.beforeClose;
  });

  useEffect(() => {
    if (props.open) {
      if (controllerRef.current) {
        if (kind === 'sheet' || kind === 'drawer') setDrawerLayout(controllerRef.current.id, kind);
        return;
      }
      const controller = mountOverlay({
        kind,
        title: latest.current.title,
        eyebrow: latest.current.eyebrow,
        description: latest.current.description,
        body: latest.current.children,
        footer: latest.current.footer,
        width: latest.current.width,
        dismissible: latest.current.dismissible,
        tone: latest.current.tone,
        workspace: latest.current.workspace,
        className: latest.current.className,
        // A form may install a different guard or release its busy flag
        // while this same controller is mounted.
        beforeClose: () => {
          const guard = visibleGuard.current;
          return guard ? guard() : true;
        },
        onClose: () => {
          controllerRef.current = null;
          latest.current.onController?.(null);
          latest.current.onOpenChange?.(false);
        },
      });
      controllerRef.current = controller;
      latest.current.onController?.(controller);
      return;
    }
    const controller = controllerRef.current;
    if (!controller) return;
    void controller.close().then((closed) => {
      if (controllerRef.current !== controller) return;
      if (closed) controllerRef.current = null;
      else if (!latest.current.open) latest.current.onOpenChange?.(true);
    });
  }, [props.open, kind]);

  useEffect(() => {
    // Owners often clear their selection while requesting a close. Keep
    // the rendered fields and actions intact until both guards accept.
    if (props.open) controllerRef.current?.setHeader({ title: props.title, eyebrow: props.eyebrow, description: props.description });
  }, [props.open, props.title, props.eyebrow, props.description]);

  useEffect(() => {
    if (props.open) controllerRef.current?.setBody(props.children);
  }, [props.open, props.children]);

  useEffect(() => {
    if (props.open) controllerRef.current?.setFooter(props.footer);
  }, [props.open, props.footer]);

  useEffect(
    () => () => {
      const controller = controllerRef.current;
      controllerRef.current = null;
      if (controller) detachOverlay(controller.id);
    },
    [],
  );

  return controllerRef;
}

/** Contextual create/edit flow that keeps the list in view. */
export function Drawer(props: OverlayProps & { sheet?: boolean }) {
  useOverlayBridge(props.sheet ? 'sheet' : 'drawer', props);
  return null;
}

/** The same flow on narrow screens. */
export function Sheet(props: OverlayProps) {
  useOverlayBridge('sheet', props);
  return null;
}

/** Irreversible confirmations only. */
export function Modal(props: OverlayProps) {
  useOverlayBridge('modal', props);
  return null;
}