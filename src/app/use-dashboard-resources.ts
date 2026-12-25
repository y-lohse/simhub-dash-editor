import { useEffect, useState } from 'react';
import type { DashboardPackage, FontFile } from '../model/dashboard';
import { loadFonts, unloadFonts, type LoadedFonts } from '../renderer/font-faces';
import { decodeImageBitmap, loadDashboardImages, type LoadedImages } from '../renderer/images';
import { imageBytes, sameImages } from './dashboard-images';
import { createLoadCache } from './load-cache';

type DashboardImages = ReadonlyMap<string, LoadedImages<ImageBitmap>>;

/** What was loaded, and what from. */
interface Shown<Source, Loaded> {
  readonly source: Source;
  readonly loaded: Loaded;
}

/**
 * The dashboard's fonts, added to the page while this is mounted; null only until the first ones
 * are ready. After a change of the list the previous fonts stay until the new ones are ready.
 */
export function useDashboardFonts(fonts: FontFile[]): LoadedFonts | null {
  const [cache] = useState(() =>
    createLoadCache(
      (list: FontFile[]) => loadFonts(list, document.fonts),
      (loaded) => {
        unloadFonts(loaded, document.fonts);
      },
    ),
  );
  const [shown, setShown] = useState<Shown<FontFile[], LoadedFonts> | null>(null);
  useEffect(() => {
    let superseded = false;
    void cache.get(fonts).then((loaded) => {
      if (!superseded) setShown({ source: fonts, loaded });
    });
    return () => {
      superseded = true;
    };
  }, [cache, fonts]);
  // Releases only once the canvas, a child, has drawn with the new fonts, and none are loading.
  useEffect(() => {
    if (shown?.source === fonts) cache.keepOnly([fonts]);
  }, [cache, shown, fonts]);
  useEffect(
    () => () => {
      cache.keepOnly([]);
    },
    [cache],
  );
  return shown?.loaded ?? null;
}

/** The latest package whose images differ from those of the one before. */
export function useImagesSource(dashboardPackage: DashboardPackage): DashboardPackage {
  const [source, setSource] = useState(dashboardPackage);
  if (!sameImages(source, dashboardPackage)) setSource(dashboardPackage);
  return source;
}

/**
 * Each dashboard file's decoded images, by its `fileIdentity`; null only until the first ones are decoded.
 * An edit decodes the image files it added, and the previous images stay until those are ready.
 */
export function useDashboardImages(dashboardPackage: DashboardPackage): DashboardImages | null {
  const [cache] = useState(() =>
    createLoadCache(decodeImageBitmap, (bitmap) => {
      bitmap.close();
    }),
  );
  const source = useImagesSource(dashboardPackage);
  const [shown, setShown] = useState<Shown<DashboardPackage, DashboardImages> | null>(null);
  useEffect(() => {
    let superseded = false;
    void loadDashboardImages(source, cache.get).then((loaded) => {
      if (!superseded) setShown({ source, loaded });
    });
    return () => {
      superseded = true;
    };
  }, [cache, source]);
  // As for the fonts: a bitmap still on the canvas must not be closed.
  useEffect(() => {
    if (shown?.source === source) cache.keepOnly(imageBytes(source));
  }, [cache, shown, source]);
  useEffect(
    () => () => {
      cache.keepOnly([]);
    },
    [cache],
  );
  return shown?.loaded ?? null;
}
