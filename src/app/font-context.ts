import { createContext } from 'react';
import type { LoadedFonts } from '../renderer/font-faces';

/** The open dashboard's loaded fonts, for the settings that name one; null until they are ready. */
export const FontsContext = createContext<LoadedFonts | null>(null);
