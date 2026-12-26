import { createContext } from 'react';
import type { SaveStatus } from './saver';

/** Whether the open dashboard is saved in the browser. */
export const SaveContext = createContext<SaveStatus>({ kind: 'saved' });
