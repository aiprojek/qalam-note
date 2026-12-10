import { useEffect, useRef, useCallback, type RefObject, type KeyboardEvent, type FocusEvent } from 'react';

const TOOLBAR_ITEM_SELECTOR = 'button:not([disabled]):not([aria-hidden="true"])';

/**
 * Roving tabindex hook for ARIA `role="toolbar"` containers.
 * Allows Tab to enter/exit the toolbar cleanly at a single stop and
 * ArrowLeft/ArrowRight (or Up/Down when vertical), Home, End to navigate items.
 */
export function useRovingToolbar<T extends HTMLElement = HTMLDivElement>(
  containerRef: RefObject<T | null>,
  orientation: 'horizontal' | 'vertical' = 'horizontal',
  deps: unknown[] = []
) {
  const activeIndexRef = useRef(0);

  const getItems = useCallback((): HTMLButtonElement[] => {
    const root = containerRef.current;
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLButtonElement>(TOOLBAR_ITEM_SELECTOR)).filter(
      (btn) => !btn.disabled && btn.getAttribute('data-roving-ignore') !== 'true'
    );
  }, [containerRef]);

  const applyTabIndices = useCallback(
    (items: HTMLButtonElement[], targetIdx: number) => {
      if (items.length === 0) return;
      const safeIdx = Math.max(0, Math.min(targetIdx, items.length - 1));
      activeIndexRef.current = safeIdx;
      items.forEach((btn, idx) => {
        btn.setAttribute('tabindex', idx === safeIdx ? '0' : '-1');
      });
    },
    []
  );

  // Synchronize tabindex attributes when items mount/change
  useEffect(() => {
    const items = getItems();
    if (items.length === 0) return;

    const activeEl = document.activeElement as HTMLButtonElement | null;
    const focusedIdx = activeEl ? items.indexOf(activeEl) : -1;
    if (focusedIdx !== -1) {
      applyTabIndices(items, focusedIdx);
    } else {
      applyTabIndices(items, activeIndexRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getItems, applyTabIndices, ...deps]);

  const onFocusCapture = useCallback(
    (e: FocusEvent<T>) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const btn = target.closest('button') as HTMLButtonElement | null;
      if (!btn || !containerRef.current?.contains(btn)) return;
      const items = getItems();
      const idx = items.indexOf(btn);
      if (idx !== -1) {
        applyTabIndices(items, idx);
      }
    },
    [containerRef, getItems, applyTabIndices]
  );

  const onKeyDown = useCallback(
    (e: KeyboardEvent<T>) => {
      const prevKey = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
      const nextKey = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown';

      if (e.key !== nextKey && e.key !== prevKey && e.key !== 'Home' && e.key !== 'End') {
        return;
      }

      const target = document.activeElement as HTMLElement | null;
      const btn = target?.closest('button') as HTMLButtonElement | null;
      if (!btn || !containerRef.current?.contains(btn)) return;

      const items = getItems();
      if (items.length === 0) return;

      const currentIdx = items.indexOf(btn);
      if (currentIdx === -1) return;

      let nextIdx = currentIdx;
      if (e.key === nextKey) {
        nextIdx = (currentIdx + 1) % items.length;
      } else if (e.key === prevKey) {
        nextIdx = (currentIdx - 1 + items.length) % items.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = items.length - 1;
      }

      e.preventDefault();
      e.stopPropagation();
      applyTabIndices(items, nextIdx);
      items[nextIdx]?.focus();
    },
    [containerRef, orientation, getItems, applyTabIndices]
  );

  return { onKeyDown, onFocusCapture };
}
