import { Badge } from '@mantine/core';
import type { DashboardFile } from '../model/dashboard';
import type { ScreenRef } from './shown-screen';

interface Props {
  file: DashboardFile;
  isMain: boolean;
  /** The screen on the canvas. */
  shown: ScreenRef;
  /** The main file's screen the automatic choice picks; null for a widget file or none. */
  autoScreenIndex: number | null;
  onSelect: (screen: ScreenRef) => void;
}

/** A file's screens, each a button that shows it. */
export function ScreenList({ file, isMain, shown, autoScreenIndex, onSelect }: Props) {
  const screens = file.dashboard.Screens ?? [];
  return (
    <>
      <h4 style={{ margin: '0.5rem 0' }}>
        {file.fileName} {isMain ? '(main)' : '(widget)'}
      </h4>
      {screens.length === 0 ? (
        <p>No screens.</p>
      ) : (
        <ul aria-label={`Screens of ${file.fileName}`}>
          {screens.map((screen, screenIndex) => {
            const isShown = shown.fileName === file.fileName && shown.screenIndex === screenIndex;
            return (
              <li key={screenIndex}>
                <button
                  type="button"
                  aria-pressed={isShown}
                  style={{ fontWeight: isShown ? 'bold' : 'normal' }}
                  onClick={() => {
                    onSelect({ fileName: file.fileName, screenIndex });
                  }}
                >
                  {screenLabel(screen.Name, screenIndex)}
                </button>{' '}
                ({itemCount(screen.Items?.length ?? 0)})
                {autoScreenIndex === screenIndex && (
                  <Badge
                    size="xs"
                    variant="light"
                    ml={4}
                    title="The screen Auto screen choice shows"
                  >
                    Auto
                  </Badge>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function itemCount(count: number): string {
  return `${String(count)} ${count === 1 ? 'item' : 'items'}`;
}

export function screenLabel(name: string | undefined, index: number): string {
  return name === undefined || name === '' ? `Screen ${String(index + 1)}` : name;
}
