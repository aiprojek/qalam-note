import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled]):not([aria-hidden="true"])',
  'input:not([disabled]):not([type="hidden"]):not([aria-hidden="true"])',
  'select:not([disabled]):not([aria-hidden="true"])',
  'textarea:not([disabled]):not([aria-hidden="true"])',
  'iframe',
  'summary',
  '[tabindex]:not([tabindex="-1"]):not([aria-hidden="true"])',
  '[contenteditable="true"]',
].join(', ');

function isVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') {
    return false;
  }
  return getComputedStyle(el).visibility !== 'hidden';
}

export function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('tabindex') !== '-1' && isVisible(el)
  );
}

/**
 * Reusable accessible dialog focus trap:
 * - Saves trigger focus on open and restores it on close.
 * - Moves initial focus to the first focusable element (or the dialog container).
 * - Traps Tab / Shift+Tab inside container.
 * - Closes dialog on Escape when enabled.
 */
export function useFocusTrap<T extends HTMLElement = HTMLDivElement>(
  isOpen: boolean,
  onClose?: () => void,
  options?: {
    containerRef?: RefObject<T | null>;
    initialFocusRef?: RefObject<HTMLElement | null>;
    closeOnEscape?: boolean;
  }
): RefObject<T | null> {
  const internalRef = useRef<T | null>(null);
  const containerRef = options?.containerRef ?? internalRef;
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const closeOnEscape = options?.closeOnEscape ?? true;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    const container = containerRef.current;

    const focusTimer = window.requestAnimationFrame(() => {
      const target = options?.initialFocusRef?.current;
      if (target && typeof target.focus === 'function') {
        target.focus();
        return;
      }
      const focusables = getFocusableElements(containerRef.current);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else if (containerRef.current) {
        if (!containerRef.current.hasAttribute('tabindex')) {
          containerRef.current.setAttribute('tabindex', '-1');
        }
        containerRef.current.focus();
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closeOnEscape) {
        e.stopPropagation();
        onCloseRef.current?.();
        return;
      }

      if (e.key !== 'Tab') return;
      const root = containerRef.current;
      if (!root) return;

      const focusables = getFocusableElements(root);
      if (focusables.length === 0) {
        e.preventDefault();
        root.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!active || active === first || !root.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (!active || active === last || !root.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener('keydown', handleKeyDown, true);

      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        window.requestAnimationFrame(() => {
          prev.focus();
        });
      }
    };
  }, [isOpen, closeOnEscape, containerRef, options?.initialFocusRef]);

  return containerRef;
}
