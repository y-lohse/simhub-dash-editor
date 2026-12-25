import { createContext } from 'react';
import type { FontFile } from '../model/dashboard';
import type { LoadedFonts } from '../renderer/font-faces';

/** The open dashboard's loaded fonts, for the settings that name one; null until they are ready. */
export const FontsContext = createContext<LoadedFonts | null>(null);

/** The open dashboard's font files, the same list until one is added or removed. */
export const FontFilesContext = createContext<readonly FontFile[]>([]);
