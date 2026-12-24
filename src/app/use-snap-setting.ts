import { useLocalStorage } from '@mantine/hooks';

/** Whether drags snap: a setting of the editor, kept in the browser. */
export function useSnapSetting(): [boolean, (snapping: boolean) => void] {
  const [snapping, setSnapping] = useLocalStorage({
    // Named for the editor: other pages of the same origin share the storage.
    key: 'simhub-dash-editor.snap',
    defaultValue: true,
    // Read before the first drag can happen, not after the first render.
    getInitialValueInEffect: false,
  });
  return [snapping, setSnapping];
}
