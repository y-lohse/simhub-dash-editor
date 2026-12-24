import { createContext } from 'react';
import type { DashboardFile } from '../model/dashboard';

/** The widget files of the open dashboard. */
export const WidgetFilesContext = createContext<readonly DashboardFile[]>([]);
