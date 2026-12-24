import { createContext } from 'react';
import type { DashboardPackage } from '../model/dashboard';

/**
 * The open dashboard as of the latest change of its images, for the settings that name one. It
 * stays the same object through other edits.
 */
export const ImagesContext = createContext<DashboardPackage | null>(null);
