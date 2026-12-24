import { createStore, get, set } from 'idb-keyval';
import type { StoredDashboard } from './stored-dashboard';

// Named for the editor: other pages of the same origin have storage of their own here.
const store = createStore('simhub-dash-editor', 'dashboard');
const KEY = 'open';

// Async, so that a browser that refuses at once rejects like one that refuses later.
export async function readSaved(): Promise<unknown> {
  return get<unknown>(KEY, store);
}

export async function writeSaved(record: StoredDashboard): Promise<void> {
  await set(KEY, record, store);
}
