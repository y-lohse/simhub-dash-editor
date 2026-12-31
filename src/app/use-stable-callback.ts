import { useCallback, useLayoutEffect, useRef } from 'react';

/** The same function for as long as the component lives, which calls the latest `callback`. */
export function useStableCallback<Args extends unknown[]>(
  callback: (...args: Args) => void,
): (...args: Args) => void {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  }, [callback]);
  return useCallback((...args: Args) => {
    latest.current(...args);
  }, []);
}
