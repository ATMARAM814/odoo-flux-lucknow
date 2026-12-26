import { useEffect, useRef } from 'react';

interface LiveSyncOptions {
  /** Only trigger on mutation paths matching one of these prefixes (e.g. ['/office/']). */
  matchPrefixes?: string[];
  /** Background poll interval in ms while the browser tab is visible. Set 0 to disable. */
  intervalMs?: number;
  /** Toggle synchronization on/off (e.g., disable while a modal form is actively submitting). */
  enabled?: boolean;
}

/**
 * Keeps FirstGear portals automatically synchronized without manual browser reloads:
 * - Immediate debounced refresh on same-user mutations via `firstgear:data-changed`.
 * - Automatic refresh on tab focus, visibility return, and network reconnect (`online`).
 * - Gentle visibility-aware background polling for multi-user updates across devices.
 */
export function useLiveSync(callback: () => void, options: LiveSyncOptions = {}) {
  const { matchPrefixes, intervalMs = 30_000, enabled = true } = options;
  const cbRef = useRef(callback);
  cbRef.current = callback;

  const prefixesKey = matchPrefixes ? matchPrefixes.join('|') : '';

  useEffect(() => {
    if (!enabled) return;

    let debounceTimer: number | null = null;
    const trigger = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        cbRef.current();
      }, 250);
    };

    const onDataChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ path?: string }>).detail;
      const changedPath = detail?.path || '';
      if (!prefixesKey) {
        trigger();
        return;
      }
      const allowed = prefixesKey.split('|');
      if (allowed.some((p) => changedPath.startsWith(p))) {
        trigger();
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        trigger();
      }
    };

    const onOnline = () => {
      trigger();
    };

    window.addEventListener('firstgear:data-changed', onDataChanged);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    let pollId: number | null = null;
    if (intervalMs > 0) {
      pollId = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          cbRef.current();
        }
      }, intervalMs);
    }

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (pollId !== null) window.clearInterval(pollId);
      window.removeEventListener('firstgear:data-changed', onDataChanged);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [enabled, intervalMs, prefixesKey]);
}
