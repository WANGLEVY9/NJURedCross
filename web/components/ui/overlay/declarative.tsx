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
import { detachOverlay, mountOverlay, type CloseGuard, type OverlayController, type OverlayKind, type OverlayTone } from './store';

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
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    if (props.open) {
      if (controllerRef.current) return;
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
        beforeClose: latest.current.beforeClose ?? null,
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
      if (closed && controllerRef.current === controller) controllerRef.current = null;
    });
  }, [props.open, kind]);

  useEffect(() => {
    controllerRef.current?.setHeader({ title: props.title, eyebrow: props.eyebrow, description: props.description });
  }, [props.title, props.eyebrow, props.description]);

  useEffect(() => {
    controllerRef.current?.setBody(props.children);
  }, [props.children]);

  useEffect(() => {
    controllerRef.current?.setFooter(props.footer);
  }, [props.footer]);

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
export function Drawer(props: OverlayProps) {
  useOverlayBridge('drawer', props);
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