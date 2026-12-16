import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import type { RenderRequest } from './protocol';

/** The files as the app's pickers give them: a lone file by name, a folder's files under its name. */
export function readInput(path: string): RenderRequest['files'] {
  const encode = (file: string) => readFileSync(file).toString('base64');
  if (statSync(path).isFile()) return [{ path: basename(path), base64: encode(path) }];
  return readdirSync(path, { recursive: true, encoding: 'utf8' })
    .map((entry) => join(path, entry))
    .filter((file) => statSync(file).isFile())
    .map((file) => ({
      path: [basename(path), ...relative(path, file).split(sep)].join('/'),
      base64: encode(file),
    }));
}
