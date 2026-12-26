// The small files the font chooser draws names with, on the page only while it is open.
import { createContext, useContext, useEffect, useState } from 'react';
import { fetchSample } from './google-fonts';

/** How long a row stays in view before its font is fetched, so that scrolling past fetches none. */
const SETTLED = 120;

export interface SampleFonts {
  /** The CSS family of a sample that was loaded; undefined before that. */
  readonly loaded: (url: string) => string | undefined;
  readonly load: (url: string, signal: AbortSignal) => Promise<string>;
  readonly release: () => void;
}

export function createSampleFonts(fontSet: FontFaceSet): SampleFonts {
  const faces = new Map<string, FontFace>();
  return {
    loaded: (url) => faces.get(url)?.family,
    load: async (url, signal) => {
      const face = new FontFace(`sample ${url}`, await fetchSample(url, signal));
      await face.load();
      signal.throwIfAborted();
      faces.set(url, face);
      fontSet.add(face);
      return face.family;
    },
    release: () => {
      for (const face of faces.values()) fontSet.delete(face);
      faces.clear();
    },
  };
}

export const SampleFontsContext = createContext<SampleFonts | null>(null);

/** The CSS family to draw the sample at `url` with; null while there is none. */
export function useSampleFont(url: string): { family: string | null; failed: boolean } {
  const samples = useContext(SampleFontsContext);
  const [result, setResult] = useState<{ url: string; family: string | null } | null>(null);
  useEffect(() => {
    if (samples === null || samples.loaded(url) !== undefined) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      samples.load(url, controller.signal).then(
        (family) => {
          setResult({ url, family });
        },
        () => {
          if (!controller.signal.aborted) setResult({ url, family: null });
        },
      );
    }, SETTLED);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [samples, url]);
  const known = samples?.loaded(url) ?? (result?.url === url ? result.family : null);
  return { family: known, failed: known === null && result?.url === url };
}
