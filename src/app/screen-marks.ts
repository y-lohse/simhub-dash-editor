// What the screen list says about a screen besides its name.
import type { Screen } from '../model/dashboard';
import { layerFlags, type ScreenKind, type ScreenRole } from '../model/screen-settings';

export const KIND_NAMES: Record<ScreenKind, string> = {
  normal: 'Normal',
  overlay: 'Overlay',
  background: 'Background',
  foreground: 'Foreground',
};

export const ROLE_NAMES: readonly { role: ScreenRole; label: string; mark: string }[] = [
  { role: 'InGameScreen', label: 'Driving', mark: 'Driving' },
  { role: 'PitScreen', label: 'In the pits', mark: 'Pits' },
  { role: 'IdleScreen', label: 'Idle', mark: 'Idle' },
];

/**
 * The kind of a layer screen, or the roles of another; `ƒ` stands for an on/off formula. `roles` is
 * false where they have no effect.
 */
export function screenMarks(
  screen: Screen,
  roles: boolean,
): { text: string; description: string } | null {
  const layers = layerFlags(screen).map((kind) => KIND_NAMES[kind]);
  const marks =
    layers.length > 0
      ? [layers.join(' + ')]
      : roles
        ? ROLE_NAMES.flatMap(({ role, mark }) => (screen[role] === true ? [mark] : []))
        : [];
  if (layers.length === 0 && roles && marks.length === 0) marks.push('No role');
  const formula = roles && (screen.ScreenEnabledExpression?.Expression ?? '').trim() !== '';
  const text = [...marks, ...(formula ? ['ƒ'] : [])].join(' · ');
  if (text === '') return null;
  const description = [
    ...(layers.length > 0
      ? [`${layers.join(' and ')} screen`]
      : roles
        ? [marks[0] === 'No role' ? 'No role' : `Shows when: ${marks.join(', ')}`]
        : []),
    ...(formula ? ['has an on/off formula'] : []),
  ].join(', ');
  return { text, description };
}
