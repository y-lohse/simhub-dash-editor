// What the screen list says about a screen besides its name.
import type { Screen } from '../model/dashboard';
import { layerFlags, screenRoles } from '../model/screen-settings';
export { KIND_NAMES, ROLE_NAMES } from '../model/screen-settings';

/**
 * The kind of a layer screen, or the roles of another; `ƒ` stands for an on/off formula. `roles` is
 * false where they have no effect.
 */
export function screenMarks(
  screen: Screen,
  roles: boolean,
): { text: string; description: string } | null {
  const layers = layerFlags(screen);
  const labels = screenRoles(screen);
  const marks = layers.length ? [labels.join(' + ')] : roles ? labels : [];
  if (layers.length === 0 && roles && marks.length === 0) marks.push('No role');
  const formula = roles && (screen.ScreenEnabledExpression?.Expression ?? '').trim() !== '';
  const text = [...marks, ...(formula ? ['ƒ'] : [])].join(' · ');
  if (text === '') return null;
  const description = [
    ...(layers.length > 0
      ? [`${labels.join(' and ')} screen`]
      : roles
        ? [marks[0] === 'No role' ? 'No role' : `Shows when: ${marks.join(', ')}`]
        : []),
    ...(formula ? ['has an on/off formula'] : []),
  ].join(', ');
  return { text, description };
}
