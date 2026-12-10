import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeDemoData } from '../../services/demoService';

export function useDemoData<T>(load: () => Promise<T>, pollIntervalMs: number = 15000) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const loader = useRef(load);
  const hasDataRef = useRef(false);
  const inFlightRef = useRef(false);
  useEffect(() => {
    loader.current = load;
  });

  const refresh = useCallback(async () => {
    try {
      const next = await loader.current();
      hasDataRef.current = true;
      setData(next);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được dữ liệu.');
    }
  }, []);

  useEffect(() => {
    let live = true;
    let request = 0;
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;

    const runLoad = async (isPoll = false) => {
      if (isPoll) {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        // Never overlap periodic polls — prevents infinite spinner starvation on slow networks
        if (inFlightRef.current) return;
      }
      const id = ++request;
      inFlightRef.current = true;
      try {
        const next = await loader.current();
        if (live && (!hasDataRef.current || request === id)) {
          hasDataRef.current = true;
          setData(next);
          setError('');
        }
      } catch (e) {
        if (live && (!hasDataRef.current || request === id)) {
          setError(e instanceof Error ? e.message : 'Không tải được dữ liệu.');
        }
      } finally {
        if (request === id) inFlightRef.current = false;
      }
    };

    void runLoad(false);

    const off = subscribeDemoData(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (live && !inFlightRef.current) void runLoad(false);
      }, 250);
    });

    const effectivePoll = pollIntervalMs > 0 ? Math.max(pollIntervalMs, 10000) : 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    if (effectivePoll > 0) {
      timer = setInterval(() => {
        void runLoad(true);
      }, effectivePoll);
    }

    return () => {
      live = false;
      off();
      if (debounceTimer) clearTimeout(debounceTimer);
      if (timer) clearInterval(timer);
    };
  }, [pollIntervalMs]);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được dữ liệu.');
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { data, error, busy, run, setError, refresh };
}
