import type { DashboardPackage } from '../model/dashboard';
import { withCurrentNames } from '../model/edit-widgets';
import type { Clipboard } from './clipboard';
import { placeIn } from './shown-screen';

/**
 * What was copied in the version `from` of the dashboard, naming the files as they are called in the
 * version `to`: a widget renamed since is still the one that was copied.
 */
export function withFilesRenamed(
  clipboard: Clipboard,
  from: DashboardPackage,
  to: DashboardPackage,
): Clipboard {
  if (from === to) return clipboard;
  const { screen, items } = clipboard;
  return {
    ...clipboard,
    screen: { ...screen, fileName: placeIn(to, from, screen)?.fileName ?? screen.fileName },
    items: withCurrentNames(items, from, to),
  };
}
